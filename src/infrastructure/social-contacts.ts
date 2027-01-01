import * as framework from 'alemonjs';
import { localContacts } from './contacts-local.js';

// The export is absent in some 2.2.x builds. Resolve it at runtime so ESM
// can link on those hosts. Only the owner observes events and closes the DB.
const shared = Reflect.get(framework, 'socialContacts') as typeof localContacts | undefined;
export const socialContacts = shared ?? localContacts;
export const fallbackContacts = shared ? undefined : localContacts;
