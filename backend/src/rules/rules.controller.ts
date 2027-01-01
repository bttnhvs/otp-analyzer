import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/current-user.decorator.js';
import { NoDemoGuard } from '../auth/no-demo.guard.js';
import { CreateRuleDto } from './dto/create-rule.dto.js';
import { ListRulesQueryDto } from './dto/list-rules-query.dto.js';
import { RulesService } from './rules.service.js';

@Controller('rules')
export class RulesController {
  constructor(private readonly rules: RulesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListRulesQueryDto) {
    return this.rules.list(user.id, query.price);
  }

  @Post()
  @UseGuards(NoDemoGuard)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateRuleDto) {
    return this.rules.create(user.id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(NoDemoGuard)
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rules.remove(user.id, id);
  }
}
