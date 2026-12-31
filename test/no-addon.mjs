// Simulate a market installation without sqlite3 native binaries.
import { registerHooks } from 'node:module';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'sqlite3') throw Error('simulate --ignore-scripts');
    return next(specifier, context);
  }
});
