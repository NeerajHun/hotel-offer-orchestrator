import { describe, expect, it } from 'vitest';
import { deduplicateHotels } from '../temporal/workflows/deduplicate';
import { SupplierHotel } from '../utils/types';

describe('deduplicateHotels', () => {
  it('selects the lower-priced offer when both suppliers return the same hotel (case-insensitive)', () => {
    const supplierA: SupplierHotel[] = [
      { hotelId: 'a1', name: 'Holtin', price: 6000, city: 'delhi', commissionPct: 10 },
      { hotelId: 'a2', name: 'Radison', price: 5900, city: 'delhi', commissionPct: 13 },
    ];
    const supplierB: SupplierHotel[] = [
      { hotelId: 'b1', name: '  holtin ', price: 5340, city: 'delhi', commissionPct: 20 },
      { hotelId: 'b2', name: 'RADISON', price: 6200, city: 'delhi', commissionPct: 15 },
    ];

    const result = deduplicateHotels(supplierA, supplierB);

    expect(result).toEqual([
      { name: 'holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
      { name: 'Radison', price: 5900, supplier: 'Supplier A', commissionPct: 13 },
    ]);
  });

  it('keeps unique hotels from either supplier', () => {
    const supplierA: SupplierHotel[] = [
      { hotelId: 'a5', name: 'Leela Ambience', price: 5500, city: 'delhi', commissionPct: 11 },
    ];
    const supplierB: SupplierHotel[] = [
      { hotelId: 'b5', name: 'Bloomrooms Connaught', price: 3800, city: 'delhi', commissionPct: 22 },
    ];

    const result = deduplicateHotels(supplierA, supplierB);

    expect(result).toEqual([
      { name: 'Bloomrooms Connaught', price: 3800, supplier: 'Supplier B', commissionPct: 22 },
      { name: 'Leela Ambience', price: 5500, supplier: 'Supplier A', commissionPct: 11 },
    ]);
  });

  it('handles one empty supplier list gracefully (single-supplier fallback)', () => {
    const supplierB: SupplierHotel[] = [
      { hotelId: 'b1', name: 'Holtin', price: 5340, city: 'delhi', commissionPct: 20 },
    ];

    expect(deduplicateHotels([], supplierB)).toEqual([
      { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
    ]);
    expect(deduplicateHotels([], [])).toEqual([]);
  });
});
