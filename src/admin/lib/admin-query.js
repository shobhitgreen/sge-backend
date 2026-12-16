import { useQueries, useQuery } from '@tanstack/react-query';
import { adminQueryOptions } from './api.js';

export function useAdminQuery(path, options = {}) {
  return useQuery({ ...adminQueryOptions(path, options.staleTime), ...options });
}

export function useAdminQueries(paths, staleTime) {
  return useQueries({ queries: paths.map((path) => adminQueryOptions(path, staleTime)) });
}
