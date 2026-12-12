import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
	worker: {
		name: "researcher-os",
		compatibilityDate: "2026-12-11",
		entrypoint: "worker/index.ts",
		domains: [],
		triggers: [triggers.scheduled({ schedule: "*/30 * * * *" })],
		env: {
			SESSION_TTL_SECONDS: bindings.secret(),
			ADMIN_PIN_HASH: bindings.secret(),
			PIN_SALT: bindings.secret(),
			DB: bindings.d1({
				name: "researcher-os",
				id: "replace-with-your-d1-database-id",
			}),
		},
	},
});
