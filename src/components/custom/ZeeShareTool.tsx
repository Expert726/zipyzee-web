'use client';
import { useLanguage } from '@/i18n/client';
import { ZeeShare } from '../zeeshare/ZeeShare';

/** ZeeShare as a tool (the app's tool 'zee-share'): the same screen as /zeeshare. */
export function ZeeShareTool() {
  return <ZeeShare lang={useLanguage()} />;
}
