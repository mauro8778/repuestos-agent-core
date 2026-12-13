import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { EvolutionClient } from '../evolution/evolution.client';
import { ExcelColumnMapping, ExcelIngestorService } from './excel-ingestor.service';

export interface ExcelIngestJob {
  tenantId: string;
  base64: string;
  mapping: ExcelColumnMapping;
  notifyWhatsApp?: {
    instance: string;
    phone: string;
  };
}

@Processor('excel-ingest', { concurrency: 2 })
export class ExcelIngestWorker extends WorkerHost {
  private readonly logger = new Logger(ExcelIngestWorker.name);

  constructor(
    private readonly excelIngestor: ExcelIngestorService,
    private readonly evolution: EvolutionClient,
  ) {
    super();
  }

  async process(job: Job<ExcelIngestJob>): Promise<{ processed: number; skipped: number }> {
    const buffer = Buffer.from(job.data.base64, 'base64');
    const result = await this.excelIngestor.ingestFromBuffer(
      job.data.tenantId,
      buffer,
      job.data.mapping,
    );

    if (job.data.notifyWhatsApp) {
      try {
        await this.evolution.sendText(
          job.data.notifyWhatsApp.instance,
          job.data.notifyWhatsApp.phone,
          `✅ Lista actualizada en bulk: ${result.processed} repuestos sincronizados (${result.skipped} filas omitidas).`,
        );
      } catch (err) {
        this.logger.warn(`No se pudo confirmar Excel por WhatsApp: ${(err as Error).message}`);
      }
    }

    return result;
  }
}
