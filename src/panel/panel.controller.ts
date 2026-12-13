import { Controller, Get, Header, HttpCode, Redirect } from '@nestjs/common';
import { PANEL_HTML } from './panel.html';

@Controller()
export class PanelController {
  @Get()
  @Redirect('/app', 302)
  root(): void {}

  @Get('favicon.ico')
  @HttpCode(204)
  favicon(): void {}

  @Get('app')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate')
  getPanel(): string {
    return PANEL_HTML;
  }
}
