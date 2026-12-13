import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { CatalogSearchService } from './catalog-search.service';
import { CompanyInfoIngestorService } from './company-info-ingestor.service';
import { CrossSellService } from './cross-sell.service';
import { ExcelIngestWorker } from './excel-ingest.worker';
import { ExcelIngestorService } from './excel-ingestor.service';

@Module({
  imports: [BullModule.registerQueue({ name: 'excel-ingest' })],
  providers: [
    CatalogSearchService,
    CrossSellService,
    ExcelIngestorService,
    CompanyInfoIngestorService,
    ExcelIngestWorker,
  ],
  exports: [
    CatalogSearchService,
    CrossSellService,
    ExcelIngestorService,
    CompanyInfoIngestorService,
    BullModule,
  ],
})
export class CatalogModule {}
