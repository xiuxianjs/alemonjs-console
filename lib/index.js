import { lifecycle } from "./app/lifecycle.js";
import { expose } from "./expose.js";
import { middlewareRouter } from "./router.js";
import { koaRouter } from "./api-router.js";
import { defineChildren } from "alemonjs";

// src/index.ts
var src_default = defineChildren({
	register() {
		return {
			middlewareRouter,
			expose,
			koaRouter,
			panelTitle: "运营控制台"
		};
	},
	...lifecycle
});

export { src_default as default };