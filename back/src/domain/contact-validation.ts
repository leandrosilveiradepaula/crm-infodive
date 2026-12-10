import type { ContactCreateInput } from '../contracts/contact';
import { normalizeAndValidatePhone, type ValidationResult } from './account-validation';

export function normalizeContactFields(input: ContactCreateInput): ValidationResult<ContactCreateInput> {
    const mobile = normalizeAndValidatePhone(input.mobile_phone);
    if (!mobile.ok) return mobile;
    const landline = normalizeAndValidatePhone(input.landline_phone);
    if (!landline.ok) return landline;
    return { ok: true, value: {
        ...input,
        name: input.name.trim(), email: input.email.trim().toLowerCase(),
        mobile_phone: mobile.value ?? '', landline_phone: landline.value ?? '',
        role: input.role.trim(), linkedin: input.linkedin.trim(),
    } };
}
