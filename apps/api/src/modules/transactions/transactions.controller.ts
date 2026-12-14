import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types';
import { CSV_TEMPLATE } from './csv-import';
import {
  CreateRecurringDto,
  CreateTransactionDto,
  ImportQuery,
  ListTransactionsQuery,
  LogRecurringDto,
  UpdateRecurringDto,
  UpdateTransactionDto,
} from './dto/transaction.dto';
import { TransactionsService } from './transactions.service';
import { Idempotent } from '../../common/idempotency/idempotency';

const MAX_CSV_BYTES = 1024 * 1024; // 1 MB
const CSV_MIME = new Set(['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel']);

@Controller()
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Get('transactions')
  list(@CurrentUser() user: AuthUser, @Query() query: ListTransactionsQuery) {
    return this.transactions.list(user.id, query);
  }

  @Get('transactions/import/template')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="walletwise-import-template.csv"')
  template() {
    return CSV_TEMPLATE;
  }

  /**
   * CSV import. Files are held in memory only (never written to disk), size-limited,
   * type-checked, and parsed as plain text — no formulas or macros are evaluated.
   */
  @Post('transactions/import')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_CSV_BYTES, files: 1 },
      fileFilter: (_req, file, cb) => {
        const okName = /\.csv$/i.test(file.originalname);
        cb(okName && CSV_MIME.has(file.mimetype) ? null : new BadRequestException('Upload a .csv file'), okName);
      },
    }),
  )
  import(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Query() query: ImportQuery,
  ) {
    if (!file) throw new BadRequestException('Attach a CSV file in the "file" field');
    const content = file.buffer.toString('utf8');
    if (content.includes('\u0000')) throw new BadRequestException('The file does not look like a text CSV');
    return this.transactions.import(user.id, content, query.dryRun);
  }

  @Get('transactions/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.transactions.get(user.id, id);
  }

  @Post('transactions')
  @Idempotent()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTransactionDto) {
    return this.transactions.create(user.id, dto);
  }

  @Patch('transactions/:id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTransactionDto) {
    return this.transactions.update(user.id, id, dto);
  }

  @Delete('transactions/:id')
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.transactions.remove(user.id, id);
    return { success: true };
  }

  @Get('recurring')
  listRecurring(@CurrentUser() user: AuthUser) {
    return this.transactions.listRecurring(user.id);
  }

  @Post('recurring')
  @Idempotent()
  createRecurring(@CurrentUser() user: AuthUser, @Body() dto: CreateRecurringDto) {
    return this.transactions.createRecurring(user.id, dto);
  }

  @Patch('recurring/:id')
  updateRecurring(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRecurringDto) {
    return this.transactions.updateRecurring(user.id, id, dto);
  }

  @Delete('recurring/:id')
  deactivateRecurring(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.transactions.deactivateRecurring(user.id, id);
  }

  @Post('recurring/:id/log')
  @Idempotent()
  logRecurring(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LogRecurringDto) {
    return this.transactions.logRecurring(user.id, id, dto);
  }
}
