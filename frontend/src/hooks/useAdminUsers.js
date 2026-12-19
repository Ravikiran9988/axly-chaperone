import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createAdminUser,
  deleteAdminUser,
  listAdminSessions,
  listAdminUsers,
  revokeAdminSession,
  revokeUserSessions,
  updateAdminUser,
} from '../services/adminUsers';

export function useAdminUsersQuery(options = {}) {
  return useQuery({
    queryKey: ['admin-users'],
    queryFn: listAdminUsers,
    ...options,
  });
}

export function useAdminSessionsQuery(params = {}, options = {}) {
  return useQuery({
    queryKey: ['admin-sessions', params],
    queryFn: () => listAdminSessions(params),
    ...options,
  });
}

export function useCreateAdminUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createAdminUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['dashboards'] });
    },
  });
}

export function useUpdateAdminUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, payload }) => updateAdminUser(userId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-sessions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboards'] });
    },
  });
}

export function useDeleteAdminUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteAdminUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-sessions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboards'] });
    },
  });
}

export function useRevokeUserSessionsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeUserSessions,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-sessions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboards'] });
    },
  });
}

export function useRevokeAdminSessionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeAdminSession,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-sessions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboards'] });
    },
  });
}
