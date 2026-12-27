import type { IncomingHttpHeaders } from 'node:http';

export type HeaderValue = string | string[] | undefined;

export interface RouteRequest {
  method?: string;
  url: string;
  headers: IncomingHttpHeaders | Record<string, HeaderValue>;
  query?: Record<string, string>;
  body?: any;
}

export interface RouteResponse {
  statusCode?: number;
  status(code: number): this;
  json(body: unknown): void;
  setHeader?(key: string, value: string): void;
  end?(body?: string): void;
}
