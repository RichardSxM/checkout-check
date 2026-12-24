import { createServerFn } from '@tanstack/react-start';
import { checkDatabase } from './db.server.ts';

export const databaseStatus = createServerFn().handler(() => checkDatabase());
