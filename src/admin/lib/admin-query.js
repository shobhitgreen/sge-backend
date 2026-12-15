import { useQueries, useQuery } from '@tanstack/react-query';
import { adminQueryOptions } from './api.js';

export function useAdminQuery(path, caller, options = {}) {
  return useQuery({ ...adminQueryOptions(path, caller, options.staleTime), ...options });
}

export function useAdminQueries(paths, caller, staleTime) {
  return useQueries({ queries: paths.map((path) => adminQueryOptions(path, caller, staleTime)) });
}
