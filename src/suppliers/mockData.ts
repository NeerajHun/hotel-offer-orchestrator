import { SupplierHotel } from '../utils/types';

export const SUPPLIER_A_HOTELS: SupplierHotel[] = [
  // Delhi - overlapping with Supplier B
  { hotelId: 'a1', name: 'Holtin', price: 6000, city: 'delhi', commissionPct: 10 },
  { hotelId: 'a2', name: 'Radison', price: 5900, city: 'delhi', commissionPct: 13 },
  { hotelId: 'a3', name: 'Taj Palace', price: 8500, city: 'delhi', commissionPct: 12 },
  { hotelId: 'a4', name: 'The Oberoi', price: 9200, city: 'delhi', commissionPct: 14 },
  // Delhi - unique to Supplier A
  { hotelId: 'a5', name: 'Leela Ambience', price: 5500, city: 'delhi', commissionPct: 11 },
  { hotelId: 'a6', name: 'ITC Maurya', price: 7400, city: 'delhi', commissionPct: 15 },
  // Mumbai - overlapping with Supplier B
  { hotelId: 'a7', name: 'Taj Mahal Palace', price: 11200, city: 'mumbai', commissionPct: 12 },
  { hotelId: 'a8', name: 'Trident Nariman Point', price: 7900, city: 'mumbai', commissionPct: 14 },
  { hotelId: 'a9', name: 'JW Marriott Juhu', price: 8800, city: 'mumbai', commissionPct: 13 },
  // Mumbai - unique to Supplier A
  { hotelId: 'a10', name: 'St. Regis Mumbai', price: 12500, city: 'mumbai', commissionPct: 10 },
];

export const SUPPLIER_B_HOTELS: SupplierHotel[] = [
  // Delhi - overlapping with Supplier A
  { hotelId: 'b1', name: 'Holtin', price: 5340, city: 'delhi', commissionPct: 20 },
  { hotelId: 'b2', name: 'Radison', price: 6200, city: 'delhi', commissionPct: 15 },
  { hotelId: 'b3', name: 'Taj Palace', price: 8100, city: 'delhi', commissionPct: 18 },
  { hotelId: 'b4', name: 'The Oberoi', price: 9600, city: 'delhi', commissionPct: 16 },
  // Delhi - unique to Supplier B
  { hotelId: 'b5', name: 'Bloomrooms Connaught', price: 3800, city: 'delhi', commissionPct: 22 },
  { hotelId: 'b6', name: 'Hyatt Regency', price: 6800, city: 'delhi', commissionPct: 17 },
  // Mumbai - overlapping with Supplier A
  { hotelId: 'b7', name: 'Taj Mahal Palace', price: 10800, city: 'mumbai', commissionPct: 18 },
  { hotelId: 'b8', name: 'Trident Nariman Point', price: 8300, city: 'mumbai', commissionPct: 15 },
  { hotelId: 'b9', name: 'JW Marriott Juhu', price: 8400, city: 'mumbai', commissionPct: 19 },
  // Mumbai - unique to Supplier B
  { hotelId: 'b10', name: 'Lemon Tree Premier', price: 4600, city: 'mumbai', commissionPct: 20 },
];
