"""Service layer for Super Admin user lifecycle, RBAC safeguards, and session revocation."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import AuthorizationError, ConflictError, ResourceNotFoundError
from app.core.security import hash_password
from app.models.admin import AdminSession, AdminUser
from app.models.enums import (
    AdminRole,
    AdminStatus,
    AuditEventType,
    ExecutionStatus,
    PolicyDecision,
    VerificationStatus,
)
from app.schemas.auth import AdminUserCreateRequest, AdminUserStatusUpdateRequest
from app.security.authentication import AdminPrincipal
from app.services.audit_service import AuditService


class AdminService:
    """Manages administrator accounts, role transitions, and session revocations."""

    def __init__(self, *, audit_service: AuditService | None = None) -> None:
        self._audit = audit_service or AuditService()

    async def create_user(
        self,
        session: AsyncSession,
        *,
        payload: AdminUserCreateRequest,
        actor: AdminPrincipal,
        settings: Settings,
        correlation_id: str,
    ) -> AdminUser:
        """Create a named administrator account with hashed credentials."""
        existing = (
            await session.execute(select(AdminUser).where(AdminUser.username == payload.username))
        ).scalar_one_or_none()
        if existing is not None:
            raise ConflictError(f"Admin user '{payload.username}' already exists.")

        user = AdminUser(
            username=payload.username,
            password_hash=hash_password(
                payload.password,
                iterations=settings.api_key_hash_iterations,
                pepper=settings.get_api_key_pepper(),
            ),
            role=payload.role.value,
            status=AdminStatus.ACTIVE.value,
        )
        session.add(user)
        await session.commit()
        await session.refresh(user)

        await self._audit.record_event(
            session,
            correlation_id=correlation_id,
            agent_id=None,
            tool_name="admin_rbac",
            action="create_user",
            resource=f"admin_users/{user.username}",
            decision=PolicyDecision.ALLOW,
            reason=f"Created administrator account '{user.username}' with role '{user.role}'.",
            policy_id=None,
            policy_version=None,
            policy_metadata={"target_user_id": str(user.id), "role": user.role},
            reviewer_id=actor.reviewer_id,
            reviewed_at=datetime.now(UTC),
            execution_status=ExecutionStatus.EXECUTED,
            verification_status=VerificationStatus.VERIFIED,
            event_type=AuditEventType.ADMIN_USER_CREATED,
        )
        return user

    async def list_users(self, session: AsyncSession) -> list[AdminUser]:
        """Return all administrator accounts ordered by username."""
        users = (
            (await session.execute(select(AdminUser).order_by(AdminUser.username.asc())))
            .scalars()
            .all()
        )
        return list(users)

    async def _count_other_active_super_admins(
        self,
        session: AsyncSession,
        *,
        exclude_user_id: UUID,
    ) -> int:
        stmt = (
            select(func.count())
            .select_from(AdminUser)
            .where(
                AdminUser.id != exclude_user_id,
                AdminUser.role == AdminRole.SUPER_ADMIN.value,
                AdminUser.status == AdminStatus.ACTIVE.value,
            )
        )
        return int((await session.execute(stmt)).scalar_one())

    async def update_user(
        self,
        session: AsyncSession,
        *,
        user_id: UUID,
        payload: AdminUserStatusUpdateRequest,
        actor: AdminPrincipal,
        correlation_id: str,
    ) -> AdminUser:
        """Update an administrator's status or role with anti-lockout and session revocation."""
        user = (
            await session.execute(select(AdminUser).where(AdminUser.id == user_id))
        ).scalar_one_or_none()
        if user is None:
            raise ResourceNotFoundError(f"Admin user '{user_id}' not found.")

        is_self = actor.user_id is not None and actor.user_id == user.id

        if payload.role is not None and payload.role.value != user.role:
            if is_self:
                raise AuthorizationError(
                    "Super Admins cannot modify or demote their own role.",
                    code="SELF_ROLE_CHANGE_FORBIDDEN",
                )
            if (
                user.role == AdminRole.SUPER_ADMIN.value
                and payload.role != AdminRole.SUPER_ADMIN
                and user.status == AdminStatus.ACTIVE.value
            ):
                remaining = await self._count_other_active_super_admins(
                    session, exclude_user_id=user.id
                )
                if remaining == 0:
                    raise ConflictError(
                        "Cannot demote the last active Super Admin account.",
                        code="LAST_SUPER_ADMIN_PROTECTED",
                    )

        if payload.status is not None and payload.status.value != user.status:
            if is_self and payload.status == AdminStatus.DISABLED:
                raise ConflictError(
                    "Cannot disable your own active administrator account.",
                    code="SELF_DISABLE_FORBIDDEN",
                )
            if (
                payload.status == AdminStatus.DISABLED
                and user.role == AdminRole.SUPER_ADMIN.value
                and user.status == AdminStatus.ACTIVE.value
            ):
                remaining = await self._count_other_active_super_admins(
                    session, exclude_user_id=user.id
                )
                if remaining == 0:
                    raise ConflictError(
                        "Cannot disable the last active Super Admin account.",
                        code="LAST_SUPER_ADMIN_PROTECTED",
                    )

        prev_role = user.role
        prev_status = user.status
        role_changed = payload.role is not None and payload.role.value != prev_role
        status_disabled = (
            payload.status == AdminStatus.DISABLED and prev_status != AdminStatus.DISABLED.value
        )

        if payload.status is not None:
            user.status = payload.status.value
        if payload.role is not None:
            user.role = payload.role.value

        revoked_sessions = 0
        now = datetime.now(UTC)
        if status_disabled or role_changed:
            revoke_stmt = (
                update(AdminSession)
                .where(
                    AdminSession.admin_user_id == user.id,
                    AdminSession.revoked_at.is_(None),
                )
                .values(revoked_at=now)
            )
            res = await session.execute(revoke_stmt)
            revoked_sessions = int(res.rowcount or 0)

        await session.commit()
        await session.refresh(user)

        await self._audit.record_event(
            session,
            correlation_id=correlation_id,
            agent_id=None,
            tool_name="admin_rbac",
            action="update_user",
            resource=f"admin_users/{user.username}",
            decision=PolicyDecision.ALLOW,
            reason=(
                f"Updated admin '{user.username}': role {prev_role}->{user.role}, "
                f"status {prev_status}->{user.status} (revoked {revoked_sessions} session(s))."
            ),
            policy_id=None,
            policy_version=None,
            policy_metadata={
                "target_user_id": str(user.id),
                "previous_role": prev_role,
                "new_role": user.role,
                "previous_status": prev_status,
                "new_status": user.status,
                "revoked_sessions": revoked_sessions,
            },
            reviewer_id=actor.reviewer_id,
            reviewed_at=now,
            execution_status=ExecutionStatus.EXECUTED,
            verification_status=VerificationStatus.VERIFIED,
            event_type=AuditEventType.ADMIN_USER_UPDATED,
        )
        return user

    async def delete_user(
        self,
        session: AsyncSession,
        *,
        user_id: UUID,
        actor: AdminPrincipal,
        correlation_id: str,
    ) -> tuple[str, int]:
        """Permanently delete an administrator account and its server-managed sessions."""
        user = (
            await session.execute(select(AdminUser).where(AdminUser.id == user_id))
        ).scalar_one_or_none()
        if user is None:
            raise ResourceNotFoundError(f"Admin user '{user_id}' not found.")

        is_self = actor.user_id is not None and actor.user_id == user.id
        if is_self:
            raise ConflictError(
                "Cannot delete your own active administrator account.",
                code="SELF_DELETE_FORBIDDEN",
            )

        if (
            user.role == AdminRole.SUPER_ADMIN.value
            and user.status == AdminStatus.ACTIVE.value
        ):
            remaining = await self._count_other_active_super_admins(
                session, exclude_user_id=user.id
            )
            if remaining == 0:
                raise ConflictError(
                    "Cannot delete the last active Super Admin account.",
                    code="LAST_SUPER_ADMIN_PROTECTED",
                )

        target_username = user.username
        target_role = user.role
        target_status = user.status
        active_sessions_count = int(
            (
                await session.execute(
                    select(func.count())
                    .select_from(AdminSession)
                    .where(
                        AdminSession.admin_user_id == user.id,
                        AdminSession.revoked_at.is_(None),
                    )
                )
            ).scalar_one()
        )

        # Explicitly purge linked session rows before removing the user so SQLite
        # (without PRAGMA foreign_keys=ON) and PostgreSQL match identically.
        await session.execute(delete(AdminSession).where(AdminSession.admin_user_id == user.id))
        await session.delete(user)
        await session.commit()

        now = datetime.now(UTC)
        await self._audit.record_event(
            session,
            correlation_id=correlation_id,
            agent_id=None,
            tool_name="admin_rbac",
            action="delete_user",
            resource=f"admin_users/{target_username}",
            decision=PolicyDecision.ALLOW,
            reason=(
                f"Deleted administrator account '{target_username}' (role={target_role}, "
                f"status={target_status}, revoked {active_sessions_count} active session(s))."
            ),
            policy_id=None,
            policy_version=None,
            policy_metadata={
                "target_user_id": str(user_id),
                "deleted_username": target_username,
                "deleted_role": target_role,
                "deleted_status": target_status,
                "revoked_sessions": active_sessions_count,
            },
            reviewer_id=actor.reviewer_id,
            reviewed_at=now,
            execution_status=ExecutionStatus.EXECUTED,
            verification_status=VerificationStatus.VERIFIED,
            event_type=AuditEventType.ADMIN_USER_DELETED,
        )
        return target_username, active_sessions_count

    async def list_sessions(
        self,
        session: AsyncSession,
        *,
        user_id: UUID | None = None,
        active_only: bool = False,
    ) -> list[AdminSession]:
        """List server-side administrator sessions ordered by creation descending."""
        filters = []
        if user_id is not None:
            filters.append(AdminSession.admin_user_id == user_id)
        if active_only:
            now = datetime.now(UTC)
            filters.append(AdminSession.revoked_at.is_(None))
            filters.append(AdminSession.expires_at > now)
        stmt = (
            select(AdminSession).where(*filters).order_by(AdminSession.created_at.desc()).limit(200)
        )
        return list((await session.execute(stmt)).scalars().all())

    async def revoke_user_sessions(
        self,
        session: AsyncSession,
        *,
        user_id: UUID,
        actor: AdminPrincipal,
        correlation_id: str,
    ) -> int:
        """Revoke all active sessions belonging to an administrator account."""
        user = (
            await session.execute(select(AdminUser).where(AdminUser.id == user_id))
        ).scalar_one_or_none()
        if user is None:
            raise ResourceNotFoundError(f"Admin user '{user_id}' not found.")

        now = datetime.now(UTC)
        stmt = (
            update(AdminSession)
            .where(
                AdminSession.admin_user_id == user.id,
                AdminSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        if actor.session_id is not None and actor.user_id == user.id:
            stmt = stmt.where(AdminSession.id != actor.session_id)

        res = await session.execute(stmt)
        revoked_count = int(res.rowcount or 0)
        await session.commit()

        await self._audit.record_event(
            session,
            correlation_id=correlation_id,
            agent_id=None,
            tool_name="admin_rbac",
            action="revoke_user_sessions",
            resource=f"admin_users/{user.username}",
            decision=PolicyDecision.ALLOW,
            reason=f"Revoked {revoked_count} active session(s) for '{user.username}'.",
            policy_id=None,
            policy_version=None,
            policy_metadata={"target_user_id": str(user.id), "revoked_count": revoked_count},
            reviewer_id=actor.reviewer_id,
            reviewed_at=now,
            execution_status=ExecutionStatus.EXECUTED,
            verification_status=VerificationStatus.VERIFIED,
            event_type=AuditEventType.ADMIN_SESSION_REVOKED,
        )
        return revoked_count

    async def revoke_session_by_id(
        self,
        session: AsyncSession,
        *,
        session_id: UUID,
        actor: AdminPrincipal,
        correlation_id: str,
    ) -> int:
        """Revoke a specific server-managed administrator session."""
        row = (
            await session.execute(select(AdminSession).where(AdminSession.id == session_id))
        ).scalar_one_or_none()
        if row is None:
            raise ResourceNotFoundError(f"Admin session '{session_id}' not found.")
        if actor.session_id is not None and actor.session_id == row.id:
            raise ConflictError(
                "Use /api/v1/auth/logout to end your own active session.",
                code="SELF_SESSION_REVOKE_USE_LOGOUT",
            )

        if row.revoked_at is not None:
            return 0

        now = datetime.now(UTC)
        row.revoked_at = now
        await session.commit()

        await self._audit.record_event(
            session,
            correlation_id=correlation_id,
            agent_id=None,
            tool_name="admin_rbac",
            action="revoke_session",
            resource=f"admin_sessions/{row.id}",
            decision=PolicyDecision.ALLOW,
            reason=f"Revoked session '{row.id}' for principal '{row.principal_id}'.",
            policy_id=None,
            policy_version=None,
            policy_metadata={"target_session_id": str(row.id), "principal_id": row.principal_id},
            reviewer_id=actor.reviewer_id,
            reviewed_at=now,
            execution_status=ExecutionStatus.EXECUTED,
            verification_status=VerificationStatus.VERIFIED,
            event_type=AuditEventType.ADMIN_SESSION_REVOKED,
        )
        return 1
