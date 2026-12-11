import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const port = Number(process.env.PORT ?? 4400);
  await app.listen(port);
  Logger.log(`Repuestos Agent Core corriendo en http://127.0.0.1:${port}`, 'Bootstrap');
}

void bootstrap();
