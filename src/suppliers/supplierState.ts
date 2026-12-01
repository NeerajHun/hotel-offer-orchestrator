import { config } from '../utils/config';
import { SupplierKey } from '../utils/types';

export interface SupplierStatusMap {
  supplierA: boolean;
  supplierB: boolean;
}

const supplierDownState: SupplierStatusMap = {
  supplierA: config.supplierADown,
  supplierB: config.supplierBDown,
};

export function normalizeSupplierKey(raw: string): SupplierKey | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'suppliera' || normalized === 'a' || normalized === 'supplier-a') {
    return 'supplierA';
  }
  if (normalized === 'supplierb' || normalized === 'b' || normalized === 'supplier-b') {
    return 'supplierB';
  }
  return null;
}

export function isSupplierDown(supplier: SupplierKey): boolean {
  return supplierDownState[supplier];
}

export function setSupplierDown(supplier: SupplierKey, down: boolean): SupplierStatusMap {
  supplierDownState[supplier] = down;
  return getSupplierStatuses();
}

export function getSupplierStatuses(): SupplierStatusMap {
  return { ...supplierDownState };
}

export function resetSupplierStatuses(): void {
  supplierDownState.supplierA = config.supplierADown;
  supplierDownState.supplierB = config.supplierBDown;
}
