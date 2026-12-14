import { Controller, Get, Header, Param } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { GeoService } from './geo.service';

/** Public, cacheable reference data for address and phone pickers. */
@Controller('geo')
@Public()
export class GeoController {
  constructor(private readonly geo: GeoService) {}

  @Get('countries')
  @Header('Cache-Control', 'public, max-age=86400')
  countries() {
    return this.geo.listCountries();
  }

  @Get('countries/:country/states')
  @Header('Cache-Control', 'public, max-age=86400')
  states(@Param('country') country: string) {
    return this.geo.listStates(country.toUpperCase());
  }

  @Get('countries/:country/states/:state/cities')
  @Header('Cache-Control', 'public, max-age=86400')
  cities(@Param('country') country: string, @Param('state') state: string) {
    return this.geo.listCities(country.toUpperCase(), state.toUpperCase());
  }
}
