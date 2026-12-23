"use server";

import { revalidatePath } from "next/cache";

import { ActionError, createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { connectSocialAccount, disconnectSocialAccount, testSocialAccount } from "./accounts";
import { chooseSocialOAuthTarget, saveSocialOAuthApp } from "./oauth-connect";
import { cancelSocialPost, retrySocialPost } from "./queue";
import { SOCIAL_ACCOUNT_LABELS, SOCIAL_ACCOUNT_SWITCH, SOCIAL_CHANNEL_LABELS, SOCIAL_OAUTH_PROVIDER, SOCIAL_PATHS } from "./rules";
import { socialAccountSchema, socialConnectSchema, socialOAuthAppSchema, socialOAuthChooseSchema, socialPostIdSchema, socialTestPostSchema } from "./schemas";
import { queueTestPost } from "./test-post";

/**
 * Post everywhere actions. Accounts (connect, test, disconnect, test post, the app and the choice of location or Page
 * of the OAuth accounts) need settings.integrations; Retry and Cancel in the Posted to log need content.publish.
 * Every action checks social.posting (and the OAuth account's own switch); the services check again.
 * Results never contain a saved value.
 */

function revalidateSocial(): void {
  revalidatePath(SOCIAL_PATHS.log);
  revalidatePath(SOCIAL_PATHS.accounts);
}

export const connectSocialAccountAction = createFormAction(socialConnectSchema, async (input) => {
  await assertFeature("social.posting");
  const ctx = await requireStaff("settings.integrations");
  const result = await connectSocialAccount(ctx, input);
  revalidateSocial();
  const label = SOCIAL_ACCOUNT_LABELS[input.account];
  if (!result.ok) throw new ActionError(`${label} was saved, but the test did not pass: ${result.error}`);
  return ok(undefined, `${label} connected as ${result.name}`);
});

export const saveSocialOAuthAppAction = createFormAction(socialOAuthAppSchema, async (input) => {
  await assertFeature("social.posting", SOCIAL_ACCOUNT_SWITCH[input.account]);
  const ctx = await requireStaff("settings.integrations");
  await saveSocialOAuthApp(ctx, input);
  revalidateSocial();
  return ok(undefined, `App saved. Now press Log in with ${SOCIAL_OAUTH_PROVIDER[input.account]}.`);
});

export const chooseSocialOAuthTargetAction = createFormAction(socialOAuthChooseSchema, async ({ account, choice }) => {
  await assertFeature("social.posting", SOCIAL_ACCOUNT_SWITCH[account]);
  const ctx = await requireStaff("settings.integrations");
  const result = await chooseSocialOAuthTarget(ctx, account, choice);
  revalidateSocial();
  const label = SOCIAL_ACCOUNT_LABELS[account];
  if (!result.ok) throw new ActionError(`${label} was saved, but the test did not pass: ${result.error}`);
  return ok(undefined, `${label} connected as ${result.name}`);
});

export const testSocialAccountAction = createAction(socialAccountSchema, async ({ account }) => {
  await assertFeature("social.posting");
  const ctx = await requireStaff("settings.integrations");
  const result = await testSocialAccount(ctx, account);
  revalidateSocial();
  if (!result.ok) throw new ActionError(`${SOCIAL_ACCOUNT_LABELS[account]}: ${result.error}`);
  return ok(undefined, `${SOCIAL_ACCOUNT_LABELS[account]} works (${result.name})`);
});

export const disconnectSocialAccountAction = createAction(socialAccountSchema, async ({ account }) => {
  await assertFeature("social.posting");
  const ctx = await requireStaff("settings.integrations");
  await disconnectSocialAccount(ctx, account);
  revalidateSocial();
  return ok(undefined, `${SOCIAL_ACCOUNT_LABELS[account]} disconnected`);
});

export const sendSocialTestPostAction = createAction(socialTestPostSchema, async ({ channel }) => {
  await assertFeature("social.posting");
  const ctx = await requireStaff("settings.integrations");
  await queueTestPost(ctx, channel);
  revalidateSocial();
  return ok(undefined, `Test post to ${SOCIAL_CHANNEL_LABELS[channel]} queued. Its result shows in the Posted to log in a minute.`);
});

export const retrySocialPostAction = createAction(socialPostIdSchema, async ({ id }) => {
  await assertFeature("social.posting");
  const ctx = await requireStaff("content.publish");
  await retrySocialPost(ctx, id);
  revalidateSocial();
  return ok(undefined, "Post queued again");
});

export const cancelSocialPostAction = createAction(socialPostIdSchema, async ({ id }) => {
  await assertFeature("social.posting");
  const ctx = await requireStaff("content.publish");
  await cancelSocialPost(ctx, id);
  revalidateSocial();
  return ok(undefined, "Post cancelled");
});
