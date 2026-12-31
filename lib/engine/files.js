import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { writeAtomicFileSync } from "alemonjs/file-storage";

// src/engine/files.ts
function atomic(file, data) {
	mkdirSync(dirname(file), {
		recursive: true,
		mode: 448
	});
	writeAtomicFileSync(file, data);
}

export { atomic };