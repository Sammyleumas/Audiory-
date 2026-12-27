import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  writeBatch,
  increment,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { makeSafeId, writeAdminAuditLog } from './libraryService';
import {
  SNIPPET_COPYRIGHT_MAX_CHARS,
  makeCompositeId,
  sanitizeSlug,
  sanitizeUsername,
  type BookAttribution,
  type CommunityComment,
  type CommunityGuidelinesConfig,
  type CommunityNotification,
  type CommunityPost,
  type CommunityReport,
  type NotificationType,
  type PostStatus,
  type PostType,
  type PublicProfile,
  type Publication,
  type ReportCategory,
  type SnippetData,
} from '../types/community';

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

// ---------- Public Creator Profiles & Unique Usernames ----------

export async function getPublicProfileByUid(uid: string): Promise<PublicProfile | null> {
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, 'publicProfiles', uid));
    if (!snap.exists()) return null;
    return snap.data() as PublicProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `publicProfiles/${uid}`);
  }
}

export async function getPublicProfileByUsername(username: string): Promise<PublicProfile | null> {
  const clean = sanitizeUsername(username);
  if (clean.length < 3) return null;
  try {
    const claimSnap = await getDoc(doc(db, 'usernames', clean));
    if (!claimSnap.exists()) return null;
    const uid = String(claimSnap.data().uid || '');
    if (!uid) return null;
    return getPublicProfileByUid(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${clean}`);
  }
}

export async function ensurePublicProfile(params: {
  uid: string;
  displayName: string;
  photoUrl?: string;
}): Promise<PublicProfile> {
  const existing = await getPublicProfileByUid(params.uid);
  if (existing) return existing;

  const baseHandle = sanitizeUsername(params.displayName || 'reader') || 'reader';
  const shortBase = baseHandle.length >= 3 ? baseHandle.slice(0, 16) : `${baseHandle}rd`;
  let chosenUsername = '';

  // Try clean handle first, then short random suffixes
  for (let i = 0; i < 6; i++) {
    const suffix = i === 0 ? '' : `_${Math.random().toString(36).slice(2, 6)}`;
    const candidate = `${shortBase}${suffix}`.slice(0, 24);
    const snap = await getDoc(doc(db, 'usernames', candidate));
    if (!snap.exists()) {
      chosenUsername = candidate;
      break;
    }
  }
  if (!chosenUsername) {
    chosenUsername = `reader_${Date.now().toString(36).slice(-6)}`;
  }

  const profileData = {
    uid: params.uid,
    username: chosenUsername,
    displayName: clampStr(params.displayName || 'Reader', 80) || 'Reader',
    bio: '',
    photoUrl: clampStr(params.photoUrl || '', 500),
    bannerUrl: '',
    interests: [] as string[],
    allowFollows: true,
    showPublicSnippets: true,
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    isSuspended: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'usernames', chosenUsername), {
      uid: params.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'publicProfiles', params.uid), profileData);
    await batch.commit();
    const fresh = await getPublicProfileByUid(params.uid);
    return fresh || (profileData as unknown as PublicProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicProfiles/${params.uid}`);
  }
}

export async function updatePublicProfile(
  uid: string,
  currentUsername: string,
  updates: {
    username?: string;
    displayName?: string;
    bio?: string;
    photoUrl?: string;
    bannerUrl?: string;
    interests?: string[];
    allowFollows?: boolean;
    showPublicSnippets?: boolean;
  },
): Promise<PublicProfile> {
  const existing = await getPublicProfileByUid(uid);
  if (!existing) throw new Error('Public profile not found.');

  let nextUsername = currentUsername;
  if (updates.username !== undefined) {
    const clean = sanitizeUsername(updates.username);
    if (clean.length < 3 || clean.length > 24) {
      throw new Error('Username must be 3–24 characters using letters, numbers, or underscores.');
    }
    if (clean !== currentUsername) {
      const claim = await getDoc(doc(db, 'usernames', clean));
      if (claim.exists() && claim.data().uid !== uid) {
        throw new Error(`@${clean} is already taken. Please pick another username.`);
      }
      nextUsername = clean;
    }
  }

  const nextData = {
    uid: existing.uid,
    username: nextUsername,
    displayName: clampStr(updates.displayName ?? existing.displayName, 80) || existing.displayName,
    bio: clampStr(updates.bio ?? existing.bio, 320),
    photoUrl: clampStr(updates.photoUrl ?? existing.photoUrl, 500),
    bannerUrl: clampStr(updates.bannerUrl ?? existing.bannerUrl, 500),
    interests: (updates.interests ?? existing.interests).slice(0, 12).map((t) => clampStr(t, 40)),
    allowFollows: updates.allowFollows ?? existing.allowFollows,
    showPublicSnippets: updates.showPublicSnippets ?? existing.showPublicSnippets,
    followersCount: existing.followersCount,
    followingCount: existing.followingCount,
    postsCount: existing.postsCount,
    isSuspended: existing.isSuspended,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    if (nextUsername !== currentUsername) {
      batch.set(doc(db, 'usernames', nextUsername), {
        uid,
        createdAt: serverTimestamp(),
      });
      if (currentUsername) {
        batch.delete(doc(db, 'usernames', currentUsername));
      }
    }
    batch.update(doc(db, 'publicProfiles', uid), nextData);
    await batch.commit();
    const fresh = await getPublicProfileByUid(uid);
    return fresh || (nextData as unknown as PublicProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${uid}`);
  }
}

export async function listPublicProfiles(max = 50): Promise<PublicProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'publicProfiles'), limit(Math.min(100, max))));
    return snap.docs
      .map((d) => d.data() as PublicProfile)
      .sort((a, b) => (b.followersCount || 0) - (a.followersCount || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'publicProfiles');
  }
}

// ---------- Following System ----------

export async function isFollowingUser(followerId: string, followingId: string): Promise<boolean> {
  if (!followerId || !followingId || followerId === followingId) return false;
  const id = makeCompositeId(followerId, followingId);
  const snap = await getDoc(doc(db, 'communityFollows', id));
  return snap.exists();
}

export async function listFollowingIds(followerId: string): Promise<string[]> {
  if (!followerId) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'communityFollows'), where('followerId', '==', followerId), limit(150)),
    );
    return snap.docs.map((d) => String(d.data().followingId || '')).filter(Boolean);
  } catch {
    return [];
  }
}

export async function listFollowerIds(followingId: string): Promise<string[]> {
  if (!followingId) return [];
  try {
    const snap = await getDocs(
      query(collection(db, 'communityFollows'), where('followingId', '==', followingId), limit(150)),
    );
    return snap.docs.map((d) => String(d.data().followerId || '')).filter(Boolean);
  } catch {
    return [];
  }
}

export async function createNotificationSafe(params: {
  recipientId: string;
  actor: Pick<PublicProfile, 'uid' | 'displayName' | 'username' | 'photoUrl'>;
  type: NotificationType;
  targetType: CommunityNotification['targetType'];
  targetId: string;
  message: string;
}): Promise<void> {
  if (!params.recipientId || params.recipientId === params.actor.uid) return;
  try {
    const notifId = makeSafeId('ntf');
    await setDoc(doc(db, 'notifications', notifId), {
      recipientId: params.recipientId,
      actorId: params.actor.uid,
      actorName: clampStr(params.actor.displayName, 80),
      actorUsername: clampStr(params.actor.username, 24),
      actorPhotoUrl: clampStr(params.actor.photoUrl, 500),
      type: params.type,
      targetType: params.targetType,
      targetId: clampStr(params.targetId, 128),
      message: clampStr(params.message, 280),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-critical notification failure should not block primary action
  }
}

export async function toggleFollowCreator(
  actor: PublicProfile,
  targetUid: string,
  currentlyFollowing: boolean,
): Promise<boolean> {
  if (actor.uid === targetUid) {
    throw new Error('You cannot follow your own profile.');
  }
  const followId = makeCompositeId(actor.uid, targetUid);
  const followRef = doc(db, 'communityFollows', followId);
  const actorRef = doc(db, 'publicProfiles', actor.uid);
  const targetRef = doc(db, 'publicProfiles', targetUid);

  try {
    const batch = writeBatch(db);
    if (currentlyFollowing) {
      batch.delete(followRef);
      batch.update(actorRef, { followingCount: increment(-1), updatedAt: serverTimestamp() });
      batch.update(targetRef, { followersCount: increment(-1) });
      await batch.commit();
      return false;
    } else {
      batch.set(followRef, {
        followerId: actor.uid,
        followingId: targetUid,
        createdAt: serverTimestamp(),
      });
      batch.update(actorRef, { followingCount: increment(1), updatedAt: serverTimestamp() });
      batch.update(targetRef, { followersCount: increment(1) });
      await batch.commit();
      await createNotificationSafe({
        recipientId: targetUid,
        actor,
        type: 'follow',
        targetType: 'profile',
        targetId: actor.username,
        message: `${actor.displayName} started following you.`,
      });
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communityFollows/${followId}`);
  }
}

// ---------- Community Posts (CRUD, Feeds & Discovery) ----------

export function enforceSnippetCopyrightCap(snippet: SnippetData): SnippetData {
  const raw = (snippet.excerpt || '').trim();
  const originalLen = snippet.originalExcerptLength ?? raw.length;
  const capped = raw.slice(0, SNIPPET_COPYRIGHT_MAX_CHARS);
  return {
    ...snippet,
    excerpt: capped,
    originalExcerptLength: originalLen,
    heading: clampStr(snippet.heading, 120),
    reflection: clampStr(snippet.reflection, 1200),
    bookTitle: clampStr(snippet.bookTitle, 180),
    bookAuthor: clampStr(snippet.bookAuthor, 120),
    chapterTitle: clampStr(snippet.chapterTitle, 160),
    pageHint: clampStr(snippet.pageHint, 40),
  };
}

export async function createOrPublishPost(params: {
  author: PublicProfile;
  existingPostId?: string;
  type: PostType;
  status: 'draft' | 'published';
  title?: string;
  subtitle?: string;
  content: string;
  excerpt?: string;
  snippetData?: SnippetData;
  bookAttribution?: BookAttribution;
  publication?: Pick<Publication, 'id' | 'slug' | 'title'> | null;
  tags?: string[];
  coverImageUrl?: string;
  allowComments?: boolean;
}): Promise<string> {
  if (params.author.isSuspended) {
    throw new Error('Your public creator profile is currently suspended from publishing.');
  }

  const postId = params.existingPostId || makeSafeId('post');
  const postRef = doc(db, 'communityPosts', postId);
  const cleanSnippet = params.snippetData
    ? enforceSnippetCopyrightCap(params.snippetData)
    : undefined;
  const cleanContent = (params.content || '').trim().slice(0, 80000);
  const autoExcerpt = clampStr(
    params.excerpt ||
      cleanSnippet?.reflection ||
      cleanSnippet?.excerpt ||
      params.subtitle ||
      cleanContent.replace(/[#*_>`~]/g, ''),
    320,
  );
  const nowMs = Date.now();

  const payload: Record<string, unknown> = {
    authorId: params.author.uid,
    authorUsername: params.author.username,
    authorName: clampStr(params.author.displayName, 80),
    authorPhotoUrl: clampStr(params.author.photoUrl, 500),
    type: params.type,
    status: params.status,
    title: clampStr(params.title || '', 180),
    subtitle: clampStr(params.subtitle || '', 280),
    content: cleanContent,
    excerpt: autoExcerpt,
    tags: (params.tags || []).map((t) => clampStr(t, 40)).filter(Boolean).slice(0, 8),
    coverImageUrl: clampStr(params.coverImageUrl || '', 500),
    allowComments: params.allowComments ?? true,
    publishedAtMs: params.status === 'published' ? nowMs : 0,
    updatedAt: serverTimestamp(),
  };

  if (cleanSnippet) payload.snippetData = cleanSnippet;
  if (params.bookAttribution && params.bookAttribution.title) {
    payload.bookAttribution = {
      title: clampStr(params.bookAttribution.title, 180),
      author: clampStr(params.bookAttribution.author, 120),
      ...(params.bookAttribution.chapterTitle
        ? { chapterTitle: clampStr(params.bookAttribution.chapterTitle, 160) }
        : {}),
      ...(params.bookAttribution.pageHint
        ? { pageHint: clampStr(params.bookAttribution.pageHint, 40) }
        : {}),
    };
  }
  if (params.publication) {
    payload.publicationId = params.publication.id;
    payload.publicationSlug = params.publication.slug;
    payload.publicationTitle = clampStr(params.publication.title, 100);
  }

  try {
    let wasAlreadyPublished = false;
    if (params.existingPostId) {
      const existingSnap = await getDoc(postRef);
      if (!existingSnap.exists()) {
        throw new Error('Post draft no longer exists.');
      }
      const existingData = existingSnap.data() as CommunityPost;
      wasAlreadyPublished = existingData.status === 'published';
      payload.authorId = existingData.authorId;
      payload.likesCount = existingData.likesCount;
      payload.commentsCount = existingData.commentsCount;
      payload.resharesCount = existingData.resharesCount;
      if (wasAlreadyPublished && existingData.publishedAtMs) {
        payload.publishedAtMs = existingData.publishedAtMs;
      }
      payload.createdAt = existingData.createdAt;
      await updateDoc(postRef, payload);
    } else {
      payload.likesCount = 0;
      payload.commentsCount = 0;
      payload.resharesCount = 0;
      payload.createdAt = serverTimestamp();
      await setDoc(postRef, payload);
    }

    // Update profile postsCount & publication articlesCount on transition to published
    if (params.status === 'published' && !wasAlreadyPublished) {
      await updateDoc(doc(db, 'publicProfiles', params.author.uid), {
        postsCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);

      if (params.publication && params.type === 'article') {
        await updateDoc(doc(db, 'publications', params.publication.id), {
          articlesCount: increment(1),
        }).catch(() => undefined);
      }

      // Notify recent followers (bounded fan-out <= 25 for starter-tier quota efficiency)
      listFollowerIds(params.author.uid)
        .then(async (followerIds) => {
          const targets = followerIds.slice(0, 25);
          await Promise.all(
            targets.map((fid) =>
              createNotificationSafe({
                recipientId: fid,
                actor: params.author,
                type: 'new_post',
                targetType: 'post',
                targetId: postId,
                message: `${params.author.displayName} published ${
                  params.title ? `"${params.title.slice(0, 60)}"` : `a new ${params.type}`
                }.`,
              }),
            ),
          );
        })
        .catch(() => undefined);
    }

    return postId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communityPosts/${postId}`);
  }
}

export async function getCommunityPost(postId: string): Promise<CommunityPost | null> {
  if (!postId) return null;
  try {
    const snap = await getDoc(doc(db, 'communityPosts', postId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<CommunityPost, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `communityPosts/${postId}`);
  }
}

export async function listPublishedPosts(max = 80): Promise<CommunityPost[]> {
  try {
    const q = query(
      collection(db, 'communityPosts'),
      where('status', '==', 'published'),
      limit(Math.min(120, max)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPost, 'id'>) }))
      .sort((a, b) => (b.publishedAtMs || 0) - (a.publishedAtMs || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'communityPosts');
  }
}

export async function listAuthorPosts(
  authorId: string,
  includeDrafts = false,
): Promise<CommunityPost[]> {
  try {
    const q = includeDrafts
      ? query(collection(db, 'communityPosts'), where('authorId', '==', authorId), limit(80))
      : query(
          collection(db, 'communityPosts'),
          where('authorId', '==', authorId),
          where('status', '==', 'published'),
          limit(80),
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPost, 'id'>) }))
      .filter((p) => (includeDrafts ? p.status !== 'removed' : p.status === 'published'))
      .sort((a, b) => (b.publishedAtMs || b.updatedAt?.toMillis?.() || 0) - (a.publishedAtMs || a.updatedAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'communityPosts');
  }
}

export async function listPublicationPosts(pubId: string): Promise<CommunityPost[]> {
  try {
    const q = query(
      collection(db, 'communityPosts'),
      where('publicationId', '==', pubId),
      where('status', '==', 'published'),
      limit(80),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPost, 'id'>) }))
      .sort((a, b) => (b.publishedAtMs || 0) - (a.publishedAtMs || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'communityPosts');
  }
}

export async function deleteCommunityPost(post: CommunityPost): Promise<void> {
  try {
    await deleteDoc(doc(db, 'communityPosts', post.id));
    if (post.status === 'published') {
      await updateDoc(doc(db, 'publicProfiles', post.authorId), {
        postsCount: increment(-1),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
      if (post.publicationId && post.type === 'article') {
        await updateDoc(doc(db, 'publications', post.publicationId), {
          articlesCount: increment(-1),
        }).catch(() => undefined);
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `communityPosts/${post.id}`);
  }
}

// ---------- Likes, Saves & Reshares ----------

export async function listUserLikedPostIds(uid: string): Promise<Set<string>> {
  if (!uid) return new Set();
  try {
    const snap = await getDocs(
      query(collection(db, 'communityLikes'), where('userId', '==', uid), limit(200)),
    );
    return new Set(snap.docs.map((d) => String(d.data().postId || '')).filter(Boolean));
  } catch {
    return new Set();
  }
}

export async function toggleLikePost(
  actor: PublicProfile,
  post: CommunityPost,
  currentlyLiked: boolean,
): Promise<boolean> {
  const likeId = makeCompositeId(post.id, actor.uid);
  const likeRef = doc(db, 'communityLikes', likeId);
  const postRef = doc(db, 'communityPosts', post.id);
  try {
    const batch = writeBatch(db);
    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.update(postRef, { likesCount: increment(-1) });
      await batch.commit();
      return false;
    } else {
      batch.set(likeRef, {
        postId: post.id,
        userId: actor.uid,
        createdAt: serverTimestamp(),
      });
      batch.update(postRef, { likesCount: increment(1) });
      await batch.commit();
      await createNotificationSafe({
        recipientId: post.authorId,
        actor,
        type: 'like',
        targetType: 'post',
        targetId: post.id,
        message: `${actor.displayName} liked your ${post.type}.`,
      });
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communityLikes/${likeId}`);
  }
}

export async function listUserSavedPostIds(uid: string): Promise<Set<string>> {
  if (!uid) return new Set();
  try {
    const snap = await getDocs(
      query(collection(db, 'communitySaves'), where('userId', '==', uid), limit(200)),
    );
    return new Set(snap.docs.map((d) => String(d.data().postId || '')).filter(Boolean));
  } catch {
    return new Set();
  }
}

export async function listSavedPosts(uid: string): Promise<CommunityPost[]> {
  const ids = Array.from(await listUserSavedPostIds(uid)).slice(0, 40);
  const results = await Promise.all(ids.map((id) => getCommunityPost(id).catch(() => null)));
  return results.filter((p): p is CommunityPost => Boolean(p && p.status === 'published'));
}

export async function toggleSavePost(
  uid: string,
  postId: string,
  currentlySaved: boolean,
): Promise<boolean> {
  const saveId = makeCompositeId(uid, postId);
  const saveRef = doc(db, 'communitySaves', saveId);
  try {
    if (currentlySaved) {
      await deleteDoc(saveRef);
      return false;
    } else {
      await setDoc(saveRef, {
        userId: uid,
        postId,
        createdAt: serverTimestamp(),
      });
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communitySaves/${saveId}`);
  }
}

export async function createResharePost(
  actor: PublicProfile,
  original: CommunityPost,
  note?: string,
): Promise<string> {
  if (actor.isSuspended) {
    throw new Error('Your public creator profile is currently suspended.');
  }
  const postId = makeSafeId('post');
  const postRef = doc(db, 'communityPosts', postId);
  const origRef = doc(db, 'communityPosts', original.id);
  const rootPost = original.reshareOfPostId ? original.reshareOfPostId : original.id;
  const nowMs = Date.now();
  const payload = {
    authorId: actor.uid,
    authorUsername: actor.username,
    authorName: clampStr(actor.displayName, 80),
    authorPhotoUrl: clampStr(actor.photoUrl, 500),
    type: 'reflection' as PostType,
    status: 'published' as PostStatus,
    title: '',
    subtitle: '',
    content: clampStr(note || '', 1200),
    excerpt: clampStr(note || original.excerpt || original.title, 320),
    tags: [],
    coverImageUrl: '',
    reshareOfPostId: rootPost,
    reshareMeta: {
      originalAuthorId: original.reshareMeta?.originalAuthorId || original.authorId,
      originalAuthorName: original.reshareMeta?.originalAuthorName || original.authorName,
      originalAuthorUsername:
        original.reshareMeta?.originalAuthorUsername || original.authorUsername,
      originalType: original.reshareMeta?.originalType || original.type,
      originalTitle: clampStr(original.reshareMeta?.originalTitle || original.title, 160),
      originalExcerpt: clampStr(
        original.reshareMeta?.originalExcerpt ||
          original.snippetData?.excerpt ||
          original.excerpt,
        240,
      ),
    },
    allowComments: true,
    likesCount: 0,
    commentsCount: 0,
    resharesCount: 0,
    publishedAtMs: nowMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(postRef, payload);
    batch.update(origRef, { resharesCount: increment(1) });
    await batch.commit();
    await createNotificationSafe({
      recipientId: original.authorId,
      actor,
      type: 'reshare',
      targetType: 'post',
      targetId: original.id,
      message: `${actor.displayName} reshared your ${original.type}.`,
    });
    return postId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communityPosts/${postId}`);
  }
}

// ---------- Comments & Replies ----------

export async function listPostComments(postId: string): Promise<CommunityComment[]> {
  try {
    const q = query(
      collection(db, 'communityComments'),
      where('postId', '==', postId),
      where('status', '==', 'active'),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityComment, 'id'>) }))
      .sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'communityComments');
  }
}

export async function addCommentToPost(params: {
  actor: PublicProfile;
  post: CommunityPost;
  body: string;
  parentComment?: CommunityComment | null;
}): Promise<CommunityComment> {
  if (params.actor.isSuspended) {
    throw new Error('Your public creator profile is currently suspended.');
  }
  const cleanBody = clampStr(params.body, 2000);
  if (!cleanBody) throw new Error('Comment cannot be empty.');
  const commentId = makeSafeId('cmt');
  const data = {
    postId: params.post.id,
    postAuthorId: params.post.authorId,
    authorId: params.actor.uid,
    authorUsername: params.actor.username,
    authorName: clampStr(params.actor.displayName, 80),
    authorPhotoUrl: clampStr(params.actor.photoUrl, 500),
    parentCommentId: params.parentComment?.id || '',
    body: cleanBody,
    status: 'active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'communityComments', commentId), data);
    batch.update(doc(db, 'communityPosts', params.post.id), { commentsCount: increment(1) });
    await batch.commit();

    if (params.parentComment && params.parentComment.authorId !== params.actor.uid) {
      await createNotificationSafe({
        recipientId: params.parentComment.authorId,
        actor: params.actor,
        type: 'reply',
        targetType: 'post',
        targetId: params.post.id,
        message: `${params.actor.displayName} replied to your comment.`,
      });
    } else {
      await createNotificationSafe({
        recipientId: params.post.authorId,
        actor: params.actor,
        type: 'comment',
        targetType: 'post',
        targetId: params.post.id,
        message: `${params.actor.displayName} commented on your ${params.post.type}.`,
      });
    }

    return { id: commentId, ...(data as unknown as Omit<CommunityComment, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communityComments/${commentId}`);
  }
}

export async function updateCommentBody(commentId: string, body: string): Promise<void> {
  const clean = clampStr(body, 2000);
  if (!clean) throw new Error('Comment cannot be empty.');
  try {
    await updateDoc(doc(db, 'communityComments', commentId), {
      body: clean,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityComments/${commentId}`);
  }
}

export async function removeComment(comment: CommunityComment): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'communityComments', comment.id));
    batch.update(doc(db, 'communityPosts', comment.postId), { commentsCount: increment(-1) });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `communityComments/${comment.id}`);
  }
}

// ---------- Publications ----------

export async function createPublication(params: {
  owner: PublicProfile;
  title: string;
  slug?: string;
  description: string;
  topics: string[];
  logoUrl?: string;
  bannerUrl?: string;
}): Promise<Publication> {
  if (params.owner.isSuspended) {
    throw new Error('Your public creator profile is currently suspended.');
  }
  const cleanTitle = clampStr(params.title, 80);
  if (cleanTitle.length < 2) throw new Error('Publication title must be at least 2 characters.');
  const cleanSlug = sanitizeSlug(params.slug || cleanTitle);
  if (cleanSlug.length < 3) throw new Error('Publication slug must be at least 3 characters.');

  const slugRef = doc(db, 'publicationSlugs', cleanSlug);
  const existingSlug = await getDoc(slugRef);
  if (existingSlug.exists()) {
    throw new Error(`The publication address "${cleanSlug}" is already taken.`);
  }

  const pubId = makeSafeId('pub');
  const data = {
    slug: cleanSlug,
    title: cleanTitle,
    description: clampStr(params.description, 400),
    logoUrl: clampStr(params.logoUrl || '', 500),
    bannerUrl: clampStr(params.bannerUrl || '', 500),
    ownerId: params.owner.uid,
    ownerUsername: params.owner.username,
    ownerName: clampStr(params.owner.displayName, 80),
    contributorIds: [] as string[],
    topics: params.topics.map((t) => clampStr(t, 40)).filter(Boolean).slice(0, 6),
    followersCount: 0,
    articlesCount: 0,
    status: 'active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(slugRef, {
      pubId,
      ownerId: params.owner.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'publications', pubId), data);
    await batch.commit();
    return { id: pubId, ...(data as unknown as Omit<Publication, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publications/${pubId}`);
  }
}

export async function updatePublication(
  pubId: string,
  updates: {
    title: string;
    description: string;
    topics: string[];
    logoUrl?: string;
    bannerUrl?: string;
    contributorIds?: string[];
  },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'publications', pubId), {
      title: clampStr(updates.title, 80),
      description: clampStr(updates.description, 400),
      topics: updates.topics.map((t) => clampStr(t, 40)).filter(Boolean).slice(0, 6),
      ...(updates.logoUrl !== undefined ? { logoUrl: clampStr(updates.logoUrl, 500) } : {}),
      ...(updates.bannerUrl !== undefined ? { bannerUrl: clampStr(updates.bannerUrl, 500) } : {}),
      ...(updates.contributorIds !== undefined
        ? { contributorIds: updates.contributorIds.slice(0, 10) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publications/${pubId}`);
  }
}

export async function listActivePublications(max = 50): Promise<Publication[]> {
  try {
    const q = query(
      collection(db, 'publications'),
      where('status', '==', 'active'),
      limit(Math.min(100, max)),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Publication, 'id'>) }))
      .sort((a, b) => (b.followersCount || 0) - (a.followersCount || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'publications');
  }
}

export async function getPublicationBySlug(slug: string): Promise<Publication | null> {
  const clean = sanitizeSlug(slug);
  if (clean.length < 3) return null;
  try {
    const claim = await getDoc(doc(db, 'publicationSlugs', clean));
    if (!claim.exists()) return null;
    const pubId = String(claim.data().pubId || '');
    if (!pubId) return null;
    const pubSnap = await getDoc(doc(db, 'publications', pubId));
    if (!pubSnap.exists()) return null;
    return { id: pubSnap.id, ...(pubSnap.data() as Omit<Publication, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `publicationSlugs/${clean}`);
  }
}

export async function listUserPublications(uid: string): Promise<Publication[]> {
  try {
    const q = query(
      collection(db, 'publications'),
      where('ownerId', '==', uid),
      where('status', '==', 'active'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Publication, 'id'>) }))
      .filter((p) => p.status === 'active');
  } catch {
    return [];
  }
}

export async function listSubscribedPublicationIds(uid: string): Promise<Set<string>> {
  if (!uid) return new Set();
  try {
    const snap = await getDocs(
      query(collection(db, 'publicationFollows'), where('userId', '==', uid), limit(100)),
    );
    return new Set(snap.docs.map((d) => String(d.data().pubId || '')).filter(Boolean));
  } catch {
    return new Set();
  }
}

export async function toggleFollowPublication(
  actor: PublicProfile,
  pub: Publication,
  currentlyFollowing: boolean,
): Promise<boolean> {
  const followId = makeCompositeId(pub.id, actor.uid);
  const followRef = doc(db, 'publicationFollows', followId);
  const pubRef = doc(db, 'publications', pub.id);
  try {
    const batch = writeBatch(db);
    if (currentlyFollowing) {
      batch.delete(followRef);
      batch.update(pubRef, { followersCount: increment(-1) });
      await batch.commit();
      return false;
    } else {
      batch.set(followRef, {
        pubId: pub.id,
        userId: actor.uid,
        createdAt: serverTimestamp(),
      });
      batch.update(pubRef, { followersCount: increment(1) });
      await batch.commit();
      await createNotificationSafe({
        recipientId: pub.ownerId,
        actor,
        type: 'publication',
        targetType: 'publication',
        targetId: pub.slug,
        message: `${actor.displayName} subscribed to ${pub.title}.`,
      });
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicationFollows/${followId}`);
  }
}

// ---------- Notifications ----------

export async function listUserNotifications(uid: string): Promise<CommunityNotification[]> {
  if (!uid) return [];
  try {
    const q = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityNotification, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch {
    return [];
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch {
    // ignore
  }
}

export async function markAllNotificationsRead(items: CommunityNotification[]): Promise<void> {
  const unread = items.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    unread.slice(0, 50).forEach((n) => {
      batch.update(doc(db, 'notifications', n.id), { read: true });
    });
    await batch.commit();
  } catch {
    // ignore
  }
}

// ---------- Reporting & Admin Moderation ----------

export async function submitCommunityReport(params: {
  reporter: PublicProfile;
  targetType: CommunityReport['targetType'];
  targetId: string;
  targetLabel: string;
  category: ReportCategory;
  details: string;
}): Promise<string> {
  const reportId = makeSafeId('rep');
  try {
    await setDoc(doc(db, 'communityReports', reportId), {
      reporterId: params.reporter.uid,
      reporterName: clampStr(params.reporter.displayName, 80),
      targetType: params.targetType,
      targetId: clampStr(params.targetId, 128),
      targetLabel: clampStr(params.targetLabel, 200),
      category: params.category,
      details: clampStr(params.details, 1500),
      status: 'open',
      resolutionNote: '',
      reviewedBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return reportId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `communityReports/${reportId}`);
  }
}

export async function adminListCommunityReports(): Promise<CommunityReport[]> {
  try {
    const snap = await getDocs(query(collection(db, 'communityReports'), limit(100)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityReport, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'communityReports');
  }
}

export async function adminResolveReport(params: {
  actorUid: string;
  actorEmail: string;
  report: CommunityReport;
  status: 'reviewed' | 'resolved' | 'dismissed';
  resolutionNote: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'communityReports', params.report.id), {
      status: params.status,
      resolutionNote: clampStr(params.resolutionNote, 600),
      reviewedBy: clampStr(params.actorEmail, 160),
      updatedAt: serverTimestamp(),
    });
    await writeAdminAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: `report.${params.status}`,
      targetType: 'report',
      targetId: params.report.id,
      detail: `Marked ${params.report.category} report on ${params.report.targetType} (${params.report.targetId}) as ${params.status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityReports/${params.report.id}`);
  }
}

export async function adminSetPostStatus(params: {
  actorUid: string;
  actorEmail: string;
  postId: string;
  status: 'published' | 'removed';
  reason?: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'communityPosts', params.postId), {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
    await writeAdminAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.status === 'removed' ? 'post.removed' : 'post.restored',
      targetType: 'post',
      targetId: params.postId,
      detail: `${params.status === 'removed' ? 'Removed' : 'Restored'} post ${params.postId}${
        params.reason ? ` — ${params.reason}` : ''
      }`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communityPosts/${params.postId}`);
  }
}

export async function adminSetProfileSuspended(params: {
  actorUid: string;
  actorEmail: string;
  targetUid: string;
  targetUsername: string;
  isSuspended: boolean;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'publicProfiles', params.targetUid), {
      isSuspended: params.isSuspended,
      updatedAt: serverTimestamp(),
    });
    await writeAdminAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.isSuspended ? 'profile.suspended' : 'profile.restored',
      targetType: 'profile',
      targetId: params.targetUid,
      detail: `${params.isSuspended ? 'Suspended' : 'Restored'} creator @${params.targetUsername}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `publicProfiles/${params.targetUid}`);
  }
}

export async function getCommunityGuidelines(): Promise<CommunityGuidelinesConfig> {
  try {
    const snap = await getDoc(doc(db, 'communityConfig', 'guidelines'));
    if (snap.exists()) return snap.data() as CommunityGuidelinesConfig;
  } catch {
    // fallback to default copy
  }
  return {
    title: 'Audiory Community Guidelines',
    rulesText:
      '1. Share thoughtfully — post reflections, reviews, essays, and brief book excerpts that invite genuine reading discussion.\n' +
      '2. Respect copyright — only share short excerpts (up to 600 characters) with accurate book and author attribution. Never upload full copyrighted chapters.\n' +
      '3. Be respectful — critique ideas, not people. Harassment, spam, impersonation, and deceptive claims are not permitted.\n' +
      '4. Keep private libraries private — only share passages and thoughts you explicitly choose to publish.',
    snippetMaxChars: SNIPPET_COPYRIGHT_MAX_CHARS,
    updatedBy: 'default',
  };
}

export async function adminSaveCommunityGuidelines(params: {
  actorUid: string;
  actorEmail: string;
  title: string;
  rulesText: string;
  snippetMaxChars: number;
}): Promise<void> {
  const safeMax = Math.max(100, Math.min(1000, Math.round(params.snippetMaxChars || 600)));
  try {
    await setDoc(doc(db, 'communityConfig', 'guidelines'), {
      title: clampStr(params.title, 120) || 'Audiory Community Guidelines',
      rulesText: clampStr(params.rulesText, 8000),
      snippetMaxChars: safeMax,
      updatedBy: params.actorUid,
      updatedAt: serverTimestamp(),
    });
    await writeAdminAuditLog({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'guidelines.updated',
      targetType: 'guidelines',
      targetId: 'guidelines',
      detail: `Updated community guidelines (snippet limit: ${safeMax} chars)`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'communityConfig/guidelines');
  }
}

export async function adminListAllPostsForModeration(): Promise<CommunityPost[]> {
  try {
    const snap = await getDocs(query(collection(db, 'communityPosts'), limit(100)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPost, 'id'>) }))
      .sort((a, b) => (b.publishedAtMs || b.updatedAt?.toMillis?.() || 0) - (a.publishedAtMs || a.updatedAt?.toMillis?.() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'communityPosts');
  }
}
