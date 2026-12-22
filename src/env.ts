import { defineEnvVars } from '@sveltejs/kit/env';

// Public + static = inlined into the bundle (accepted for an offline kiosk).
export const variables = defineEnvVars({
	PUBLIC_ADMIN_PASSWORD: { public: true, static: true, schema: (v: string | undefined) => v || '2013' }
});
