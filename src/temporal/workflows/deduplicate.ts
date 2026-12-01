import { OrchestratedHotel, SupplierHotel, SupplierName } from '../../utils/types';

export function deduplicateHotels(
  supplierAHotels: SupplierHotel[],
  supplierBHotels: SupplierHotel[],
): OrchestratedHotel[] {
  const bestByName = new Map<string, OrchestratedHotel>();

  const ingest = (hotels: SupplierHotel[], supplier: SupplierName): void => {
    for (const hotel of hotels) {
      const normalizedName = hotel.name.trim().toLowerCase();
      if (!normalizedName) continue;

      const candidate: OrchestratedHotel = {
        name: hotel.name.trim(),
        price: hotel.price,
        supplier,
        commissionPct: hotel.commissionPct,
      };

      const existing = bestByName.get(normalizedName);
      if (!existing || candidate.price < existing.price) {
        bestByName.set(normalizedName, candidate);
      }
    }
  };

  ingest(supplierAHotels, 'Supplier A');
  ingest(supplierBHotels, 'Supplier B');

  return Array.from(bestByName.values()).sort((a, b) => a.price - b.price);
}
