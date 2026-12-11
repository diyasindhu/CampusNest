// The team accounts seeded on first launch. Kept in one place so the
// seed file and the README stay in sync. Not shown anywhere in the app.
import { Role } from '../models';

/** Starting password for every seeded account. Each person can sign up separately with their own. */
export const DEMO_PASSWORD = 'roombook123';

export const USERS: { id: string; name: string; email: string; role: Role }[] = [
  { id: 'u1', name: 'Aakhila', email: 'aakhila@college.edu', role: 'student' },
  { id: 'u2', name: 'Aakshi', email: 'aakshi@college.edu', role: 'student' },
  { id: 'u3', name: 'Avani', email: 'avani@college.edu', role: 'student' },
  { id: 'admin', name: 'Diya', email: 'diya@admin.ac', role: 'admin' },
];

