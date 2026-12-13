import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module';
import { CatalogModule } from '../catalog/catalog.module';
import { SimulatorController } from './simulator.controller';

@Module({
  imports: [AgentModule, CatalogModule],
  controllers: [SimulatorController],
})
export class SimulatorModule {}
