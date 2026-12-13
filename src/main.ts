import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '15mb' });
  const port = Number(process.env.PORT ?? 4400);
  await app.listen(port);
  Logger.log(`Repuestos Agent Core corriendo en http://127.0.0.1:${port}`, 'Bootstrap');
}

void bootstrap();
