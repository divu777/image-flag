import { Storage } from "@google-cloud/storage";
import { GoogleAuth, Impersonated } from "google-auth-library";

export interface ObjectStorage {
  upload(objectPath: string, buffer: Buffer, mimeType: string): Promise<void>;
  getSignedUrl(objectPath: string): Promise<string>;
  delete(objectPath: string): Promise<void>;
}

export async function createGcsStorage(bucketName: string, signerServiceAccount?: string): Promise<ObjectStorage> {
  const storage = await buildStorageClient(signerServiceAccount);
  const bucket = storage.bucket(bucketName);

  return {
    async upload(objectPath, buffer, mimeType) {
      await bucket.file(objectPath).save(buffer, { contentType: mimeType, resumable: false });
    },
    async getSignedUrl(objectPath) {
      const [url] = await bucket.file(objectPath).getSignedUrl({
        action: "read",
        expires: Date.now() + 15 * 60 * 1000,
      });
      return url;
    },
    async delete(objectPath) {
      await bucket.file(objectPath).delete({ ignoreNotFound: true });
    },
  };
}

async function buildStorageClient(signerServiceAccount?: string): Promise<Storage> {
  if (!signerServiceAccount) {
    // On Cloud Run/GCE the attached service account identity can self-sign via
    // the IAM credentials API directly — no impersonation needed there.
    return new Storage();
  }

  // Local dev runs as a user identity via Application Default Credentials,
  // which has no private key and therefore *cannot* sign URLs itself
  // ("Cannot sign data without `client_email`"). Impersonating a real service
  // account (granted `roles/iam.serviceAccountTokenCreator` on itself to this
  // user) gets us signing capability without ever downloading a key file —
  // which is also blocked by this project's org policy.
  const auth = new GoogleAuth();
  const sourceClient = await auth.getClient();
  const impersonated = new Impersonated({
    sourceClient,
    targetPrincipal: signerServiceAccount,
    lifetime: 3600,
    delegates: [],
    targetScopes: ["https://www.googleapis.com/auth/cloud-platform"],
  });

  return new Storage({ authClient: impersonated as any });
}
