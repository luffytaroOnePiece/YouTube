import { useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

export const INITIAL_VIDEO_FILTERS = {
  group: 'All',
  category: 'All',
  playlist: 'All',
  resolution: 'All',
  search: '',
  sort: 'Newest First',
};

export const FILTER_PARAM_KEYS = Object.keys(INITIAL_VIDEO_FILTERS);

export function buildFilterSearchString(filters) {
  const params = new URLSearchParams();
  FILTER_PARAM_KEYS.forEach((key) => {
    const value = filters[key];
    if (value !== undefined && value !== null && value !== '' && value !== INITIAL_VIDEO_FILTERS[key]) {
      params.set(key, String(value));
    }
  });
  const str = params.toString();
  return str ? `?${str}` : '';
}

export function useVideoFilters() {
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo(() => {
    const state = { ...INITIAL_VIDEO_FILTERS };
    FILTER_PARAM_KEYS.forEach((key) => {
      const paramValue = searchParams.get(key);
      if (paramValue !== null) {
        state[key] = paramValue;
      }
    });
    return state;
  }, [searchParams]);

  const setFilters = useCallback(
    (update, options = {}) => {
      setSearchParams(
        (prev) => {
          const current = { ...INITIAL_VIDEO_FILTERS };
          FILTER_PARAM_KEYS.forEach((key) => {
            const paramValue = prev.get(key);
            if (paramValue !== null) current[key] = paramValue;
          });

          const nextFilters =
            typeof update === 'function' ? update(current) : { ...current, ...update };

          const next = new URLSearchParams(prev);
          FILTER_PARAM_KEYS.forEach((key) => {
            const val = nextFilters[key];
            if (val === undefined || val === null || val === '' || val === INITIAL_VIDEO_FILTERS[key]) {
              next.delete(key);
            } else {
              next.set(key, String(val));
            }
          });
          return next;
        },
        { replace: options.replace ?? false },
      );
    },
    [setSearchParams],
  );

  return [filters, setFilters];
}
