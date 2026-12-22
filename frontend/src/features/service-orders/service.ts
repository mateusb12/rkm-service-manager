// @ts-nocheck

import { apiRequest } from '../../shared/api/http';
import { CYLINDER_DIMENSIONS, isCylinderOrderType } from './model';

const CYLINDER_FIELDS = [...CYLINDER_DIMENSIONS.map(({ key }) => key), 'cylinderOptionalItems', 'cylinderOptionalItemsOther'];

const SERVICE_ORDER_CACHE_TTL_MS = 30_000;

const createRequestCache = (ttlMs) => {
  let value;
  let fetchedAt = 0;
  let pending;
  let scope;
  let version = 0;

  const activeScope = () => {
    try {
      return JSON.parse(window.sessionStorage.getItem('rkm-auth-tokens') || '{}').user?.id || null;
    } catch {
      return null;
    }
  };

  const syncScope = () => {
    const nextScope = activeScope();
    if (scope === nextScope) return;
    scope = nextScope;
    value = undefined;
    fetchedAt = 0;
    pending = undefined;
    version += 1;
  };

  return {
    get() {
      syncScope();
      return value;
    },
    load(fetchValue) {
      syncScope();
      if (value !== undefined && Date.now() - fetchedAt < ttlMs) return Promise.resolve(value);
      if (pending) return pending;

      const requestVersion = version;
      const request = Promise.resolve()
        .then(fetchValue)
        .then((nextValue) => {
          if (version === requestVersion) {
            value = nextValue;
            fetchedAt = Date.now();
          }
          return nextValue;
        })
        .finally(() => {
          if (pending === request) pending = undefined;
        });
      pending = request;
      return request;
    },
    invalidate() {
      syncScope();
      value = undefined;
      fetchedAt = 0;
      pending = undefined;
      version += 1;
    },
  };
};

const serviceEntriesCache = createRequestCache(SERVICE_ORDER_CACHE_TTL_MS);
const serviceEntryStagesCache = createRequestCache(SERVICE_ORDER_CACHE_TTL_MS);

const normalizeServiceEntryPayload = (entry) => {
  const { availableThroughStage, ...payload } = entry;

  if (isCylinderOrderType(payload.orderType)) {
    payload.cylinderOptionalItems = Array.isArray(payload.cylinderOptionalItems) ? payload.cylinderOptionalItems : [];
  } else {
    CYLINDER_FIELDS.forEach((field) => delete payload[field]);
  }

  return payload;
};

/*
 * HTTP service for service orders.
 *
 * React views and import tools use this module to communicate with the
 * backend API. Database persistence belongs to the backend repository.
 */

export const getCachedServiceEntries = () => serviceEntriesCache.get();

export const loadServiceEntries = ({ forceRefresh = false } = {}) => {
  if (forceRefresh) serviceEntriesCache.invalidate();
  return serviceEntriesCache.load(async () => {
    const response = await apiRequest('/service-orders');
    if (!response.ok) throw new Error('service_orders_query_failed');
    const parsed = await response.json();
    return Array.isArray(parsed) ? parsed : [];
  });
};

export const getCachedServiceEntryStages = () => serviceEntryStagesCache.get();

export const loadServiceEntryStages = () =>
  serviceEntryStagesCache.load(async () => {
    const response = await apiRequest('/service-orders/stages');
    if (!response.ok) throw new Error('service_order_stages_query_failed');
    const parsed = await response.json();
    return Array.isArray(parsed) ? parsed : [];
  });

export const getServiceEntry = async (id) => {
  const response = await apiRequest(`/service-orders/${encodeURIComponent(id)}`);
  if (!response.ok) {
    if (response.status === 403) throw new Error('service_order_details_restricted');
    if (response.status === 404) throw new Error('service_order_not_found');
    throw new Error('service_order_query_failed');
  }
  return response.json();
};

export const confirmServiceEntryDelivery = async (id, warrantyDays) => {
  const response = await apiRequest(`/service-orders/${encodeURIComponent(id)}/delivery`, {
    method: 'POST',
    body: JSON.stringify({ warrantyDays }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'delivery_confirmation_failed');
  }
  const deliveredEntry = await response.json();
  serviceEntriesCache.invalidate();
  return deliveredEntry;
};

export const createWarrantyServiceEntry = async (id, customerReport) => {
  const response = await apiRequest(`/service-orders/${encodeURIComponent(id)}/warranty`, {
    method: 'POST',
    body: JSON.stringify({ customerReport }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'warranty_service_order_create_failed');
  }
  const createdEntry = await response.json();
  serviceEntriesCache.invalidate();
  return createdEntry;
};

export const saveServiceEntry = async (entry, update = Boolean(entry.id)) => {
  const payload = normalizeServiceEntryPayload(entry);
  const response = await apiRequest(update && entry.id ? `/service-orders/${encodeURIComponent(entry.id)}` : '/service-orders', {
    method: update && entry.id ? 'PUT' : 'POST',
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || (response.status === 409 ? 'service_order_conflict' : 'service_order_save_failed'));
  }
  const savedEntry = await response.json();
  serviceEntriesCache.invalidate();
  return savedEntry;
};

export const saveServiceEntries = async (entries) => {
  for (const entry of entries) {
    await saveServiceEntry(entry, Boolean(entry.id));
  }
  return true;
};

export const deleteServiceEntry = async (entry) => {
  const response = await apiRequest(`/service-orders/${encodeURIComponent(entry.id)}`, {
    method: 'DELETE',
  });
  if (!response.ok) throw new Error('service_order_delete_failed');
  serviceEntriesCache.invalidate();
};
