import { Module } from '@nestjs/common';
import { CatalogSearchService } from './catalog-search.service';
import { ExcelIngestorService } from './excel-ingestor.service';

@Module({
  providers: [CatalogSearchService, ExcelIngestorService],
  exports: [CatalogSearchService, ExcelIngestorService],
})
export class CatalogModule {}
