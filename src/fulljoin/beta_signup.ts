export type BetaAccount = {
  auth_user_id: string;
  nickname: string;
};

export type ProvisionError = Error & { code?: string };

export type BetaAccountDependencies = {
  findByNickname: () => Promise<BetaAccount | null>;
  verifyPin: () => Promise<BetaAccount | null>;
  createAuthUser: () => Promise<string>;
  provision: (authUserId: string) => Promise<void>;
  deleteAuthUser: (authUserId: string) => Promise<void>;
};

export class BetaSignupDisabledError extends Error {
  constructor() {
    super("beta_signup_disabled");
  }
}

export class InvalidBetaCredentialsError extends Error {
  constructor() {
    super("invalid_beta_credentials");
  }
}

export class BetaSignupCapacityError extends Error {
  constructor() {
    super("beta_signup_capacity_reached");
  }
}

async function verifiedOrThrow(dependencies: BetaAccountDependencies): Promise<BetaAccount> {
  const verified = await dependencies.verifyPin();
  if (verified === null) throw new InvalidBetaCredentialsError();
  return verified;
}

export async function resolveBetaAccount(input: {
  signupEnabled: boolean;
  dependencies: BetaAccountDependencies;
}): Promise<{ account: BetaAccount; accountCreated: boolean; createdAuthUserId: string | null }> {
  const existing = await input.dependencies.findByNickname();
  if (existing !== null) {
    return { account: await verifiedOrThrow(input.dependencies), accountCreated: false, createdAuthUserId: null };
  }

  if (!input.signupEnabled) {
    // verify_beta_login performs the same bcrypt work for an unknown nickname.
    await input.dependencies.verifyPin();
    throw new BetaSignupDisabledError();
  }

  const createdAuthUserId = await input.dependencies.createAuthUser();
  try {
    await input.dependencies.provision(createdAuthUserId);
    const account = await input.dependencies.findByNickname();
    if (account === null || account.auth_user_id !== createdAuthUserId) throw new Error("beta_account_not_provisioned");
    return { account, accountCreated: true, createdAuthUserId };
  } catch (error) {
    await input.dependencies.deleteAuthUser(createdAuthUserId);
    const provisionError = error as ProvisionError;
    if (provisionError.code !== "23505") throw error;

    // A concurrent request won the unique nickname insert. Only its original PIN may log in.
    const racedAccount = await input.dependencies.findByNickname();
    if (racedAccount === null) throw error;
    return { account: await verifiedOrThrow(input.dependencies), accountCreated: false, createdAuthUserId: null };
  }
}
