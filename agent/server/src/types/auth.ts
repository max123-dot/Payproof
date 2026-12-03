/**
 * Shape of the authenticated user attached to a request. Kept free of
 * `passwordHash` by construction: the authentication query selects only these
 * columns, so a leak would require changing this type.
 */
export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  createdAt: Date;
  updatedAt: Date;
}
