export type SupplierName = 'Supplier A' | 'Supplier B';
export type SupplierKey = 'supplierA' | 'supplierB';

export interface SupplierHotel {
  hotelId: string;
  name: string;
  price: number;
  city: string;
  commissionPct: number;
}

export interface OrchestratedHotel {
  name: string;
  price: number;
  supplier: SupplierName;
  commissionPct: number;
}

export interface ComponentHealth {
  status: 'up' | 'down';
  latencyMs: number;
  error?: string;
}

export interface HealthCheckResponse {
  status: 'ok' | 'degraded';
  timestamp: string;
  components: {
    supplierA: ComponentHealth;
    supplierB: ComponentHealth;
    redis: ComponentHealth;
    temporal: ComponentHealth;
  };
}
