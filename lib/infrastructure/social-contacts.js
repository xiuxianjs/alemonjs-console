import { localContacts } from "./contacts-local.js";
import * as framework from "alemonjs";

// src/infrastructure/social-contacts.ts
const shared = Reflect.get(framework, "socialContacts");
const socialContacts = shared ?? localContacts;
const fallbackContacts = shared ? void 0 : localContacts;

export { fallbackContacts, socialContacts };