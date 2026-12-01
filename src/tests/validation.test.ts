import { describe, expect, it } from 'vitest';
import { validateHotelsQuery } from '../api/hotelsRouter';
import { ValidationError } from '../utils/errors';

describe('validateHotelsQuery', () => {
  it('normalizes city and parses valid minPrice and maxPrice', () => {
    const parsed = validateHotelsQuery({
      city: '  Delhi ',
      minPrice: '5000',
      maxPrice: '6000',
    });

    expect(parsed).toEqual({
      city: 'delhi',
      minPrice: 5000,
      maxPrice: 6000,
      refresh: false,
    });
  });

  it('allows omitted bounds and refresh=true', () => {
    expect(validateHotelsQuery({ city: 'Mumbai', refresh: 'true' })).toEqual({
      city: 'mumbai',
      minPrice: undefined,
      maxPrice: undefined,
      refresh: true,
    });
  });

  it('throws ValidationError when city is missing or blank', () => {
    expect(() => validateHotelsQuery({})).toThrow(ValidationError);
    expect(() => validateHotelsQuery({ city: '   ' })).toThrow(ValidationError);
  });

  it('throws ValidationError for invalid or negative prices', () => {
    expect(() => validateHotelsQuery({ city: 'delhi', minPrice: '-10' })).toThrow(ValidationError);
    expect(() => validateHotelsQuery({ city: 'delhi', maxPrice: 'abc' })).toThrow(ValidationError);
    expect(() => validateHotelsQuery({ city: 'delhi', minPrice: 'Infinity' })).toThrow(ValidationError);
  });

  it('throws ValidationError when minPrice exceeds maxPrice', () => {
    expect(() =>
      validateHotelsQuery({ city: 'delhi', minPrice: '7000', maxPrice: '5000' }),
    ).toThrow(ValidationError);
  });
});
