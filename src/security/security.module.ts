import { Global, Module } from '@nestjs/common';
import { CryptoService } from './crypto.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { RateLimitService } from './rate-limit.service';

@Global()
@Module({
  providers: [CryptoService, JwtAuthGuard, RolesGuard, RateLimitService],
  exports: [CryptoService, JwtAuthGuard, RolesGuard, RateLimitService],
})
export class SecurityModule {}
