import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

// Marks a route (or a whole controller) as open. Every other route requires a valid access token.
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
