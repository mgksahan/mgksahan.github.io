import { cognitoService } from './cognitoService';

const API_URL = import.meta.env.VITE_API_URL || '';

// Writes need the owner's Cognito ID token; prefer a freshly refreshed one over the stored copy
async function bearer(token) {
  const fresh = (await cognitoService.getIdToken()) || token;
  return fresh ? (fresh.startsWith('Bearer ') ? fresh : `Bearer ${fresh}`) : '';
}

// GET a private path as the signed-in person. Errors carry .status (0 when signed out).
async function getMine(path, fallback) {
  const auth = await bearer();
  if (!auth) throw Object.assign(new Error('Not signed in.'), { status: 0 });
  const res = await fetch(`${API_URL}${path}`, { headers: { 'Authorization': auth } });
  if (!res.ok) throw await failure(res, fallback);
  return await res.json();
}
async function sendMine(method, path, body) {
  const auth = await bearer();
  if (!auth) throw Object.assign(new Error('Not signed in.'), { status: 0 });
  const res = await fetch(`${API_URL}${path}`, { method, headers: { 'Content-Type': 'application/json', 'Authorization': auth }, body: body && JSON.stringify(body) });
  if (!res.ok) throw await failure(res, 'That did not go through. Try again.');
  return await res.json();
}
async function failure(res, fallback) {
  const body = await res.json().catch(() => ({}));
  return Object.assign(new Error(body.error || body.message || fallback), { status: res.status });
}

export const apiService = {
  isConfigured: !!API_URL,

  // 1. FETCH DYNAMODB POSTS
  fetchPosts: async () => {
    if (!API_URL) return [];
    try {
      const res = await fetch(`${API_URL}/posts`);
      if (!res.ok) throw new Error('Failed to fetch posts from API');
      return await res.json();
    } catch (e) {
      console.error('[API ERROR] fetchPosts failed:', e);
      return [];
    }
  },

  // 2. CREATE DYNAMODB POST
  createPost: async (postData, token) => {
    if (!API_URL) throw new Error('API URL is not configured.');
    const authHeader = await bearer(token);
    const res = await fetch(`${API_URL}/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader
      },
      body: JSON.stringify(postData)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Failed to publish post.');
    }
    return await res.json();
  },

  // 2a. UPDATE / DELETE DYNAMODB POST (owner only)
  updatePost: async (id, postData, token) => {
    if (!API_URL) throw new Error('API URL is not configured.');
    const authHeader = await bearer(token);
    const res = await fetch(`${API_URL}/posts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader
      },
      body: JSON.stringify(postData)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Failed to save post.');
    }
    return await res.json();
  },

  deletePost: async (id, token) => {
    if (!API_URL) throw new Error('API URL is not configured.');
    const authHeader = await bearer(token);
    const res = await fetch(`${API_URL}/posts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'Authorization': authHeader }
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Failed to delete post.');
    }
  },

  // 2b. UPLOAD POST IMAGE (presigned S3 PUT, served via CloudFront)
  uploadImage: async (file, token) => {
    if (!API_URL) throw new Error('API URL is not configured.');
    const authHeader = await bearer(token);
    const res = await fetch(`${API_URL}/uploads`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader
      },
      body: JSON.stringify({ contentType: file.type, size: file.size })
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Failed to prepare image upload.');
    }
    const { uploadUrl, imageUrl, cacheControl } = await res.json();

    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type,
        'Cache-Control': cacheControl
      },
      body: file
    });
    if (!putRes.ok) throw new Error('Image upload to storage failed.');
    return imageUrl;
  },

  // 3. FETCH DYNAMODB COMMENTS
  fetchComments: async (postSlug) => {
    if (!API_URL) return [];
    try {
      const res = await fetch(`${API_URL}/comments?postSlug=${encodeURIComponent(postSlug)}`);
      if (!res.ok) throw new Error('Failed to fetch comments');
      return await res.json();
    } catch (e) {
      console.error('[API ERROR] fetchComments failed:', e);
      return [];
    }
  },

  // 4. CREATE DYNAMODB COMMENT
  createComment: async (commentData, token) => {
    if (!API_URL) throw new Error('API URL is not configured.');
    
    const headers = {
      'Content-Type': 'application/json'
    };
    if (token) {
      headers['Authorization'] = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
    }

    const res = await fetch(`${API_URL}/comments`, {
      method: 'POST',
      headers,
      body: JSON.stringify(commentData)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Failed to submit comment.');
    }
    return await res.json();
  },

  // WHO AM I: { sub, owner, sections }. A 403 means no section is switched on.
  fetchMe: () => getMine('/me', 'Failed to load your account.'),

  // MY THEME: { bg, food, organizer, gym, body } as #rrggbb, or null for the original look. GET /me returns it.
  saveTheme: (theme) => sendMine('PUT', '/me/theme', { theme }),

  // ACTIVITY KEY: lets an iPhone Shortcut send this person's active calories and weigh-ins. { createdAt, syncedAt, saved, problem, weight? };
  // the key itself only comes back when it is made.
  fetchActivityKey: () => getMine('/me/activity-key', 'Failed to load your connection.'),
  createActivityKey: () => sendMine('POST', '/me/activity-key'),
  removeActivityKey: () => sendMine('DELETE', '/me/activity-key'),

  // PEOPLE (owner only): every account and the sections switched on for it
  fetchPeople: () => getMine('/admin/people', 'Failed to load people.'),
  setPersonSections: async (sub, sections) => {
    const res = await fetch(`${API_URL}/admin/people/${encodeURIComponent(sub)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': await bearer() },
      body: JSON.stringify({ sections })
    });
    if (!res.ok) throw await failure(res, 'Failed to save.');
    return await res.json();
  },

  // Gym logs and body weight below are the signed-in person's own (GET /me/fitness)
  // 5. FETCH UNIQUE FITNESS EXERCISES
  fetchFitnessExercises: async () => {
    if (!API_URL) return [];
    try {
      return await getMine('/me/fitness', 'Failed to fetch exercises');
    } catch (e) {
      console.error('[API ERROR] fetchFitnessExercises failed:', e);
      return [];
    }
  },

  // 6. FETCH FITNESS HISTORY FOR EXERCISE
  fetchFitnessHistory: async (exerciseName) => {
    if (!API_URL) return [];
    return await getMine(`/me/fitness?exercise_name=${encodeURIComponent(exerciseName)}`, 'Failed to fetch history');
  },

  // 7. FETCH FITNESS FOR SPECIFIC DATE (ALL EXERCISES)
  fetchFitnessDay: async (date) => {
    if (!API_URL) return [];
    try {
      return await getMine(`/me/fitness?date=${encodeURIComponent(date)}`, 'Failed to fetch fitness day logs');
    } catch (e) {
      console.error('[API ERROR] fetchFitnessDay failed:', e);
      return [];
    }
  },

  // 8. CREATE FITNESS LOG
  createFitnessLog: async (fitnessData) => {
    if (!API_URL) throw new Error('API URL is not configured.');
    const res = await fetch(`${API_URL}/fitness`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': await bearer()
      },
      body: JSON.stringify(fitnessData)
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || errData.message || 'Failed to submit fitness log.');
    }
    return await res.json();
  },

  // 9. SYNC RENPHO WEIGHT
  syncRenphoWeight: async () => {
    if (!API_URL) throw new Error('API URL is not configured.');
    const res = await fetch(`${API_URL}/fitness/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': await bearer()
      }
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || errData.message || 'Failed to sync Renpho weight.');
    }
    return await res.json();
  },

  // 11. TIME TRACKER (your own items): one item per task / entry / timer / settings
  fetchTrack: async () => {
    if (!API_URL) throw new Error('API URL is not configured.');
    const res = await fetch(`${API_URL}/track`, { headers: { 'Authorization': await bearer() } });
    if (!res.ok) throw await failure(res, 'Failed to load tracker.');
    return await res.json();
  },
  putTrack: async (kind, id, data, updatedAt) => {
    if (!API_URL) throw new Error('API URL is not configured.');
    const res = await fetch(`${API_URL}/track/${kind}/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': await bearer() },
      body: JSON.stringify({ data, updatedAt })
    });
    if (!res.ok) throw await failure(res, 'Failed to save tracker item.');
    return await res.json();
  },
  deleteTrack: async (kind, id, updatedAt) => {
    if (!API_URL) throw new Error('API URL is not configured.');
    const res = await fetch(`${API_URL}/track/${kind}/${id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', 'Authorization': await bearer() },
      body: JSON.stringify({ updatedAt })
    });
    if (!res.ok) throw await failure(res, 'Failed to delete tracker item.');
    return await res.json();
  },

  // 9a. FRIENDS: who they are, what each shares, and a friend's food entries (as far as they allow)
  fetchFriends: () => getMine('/friends', 'Failed to load friends.'),
  addFriend: (email) => sendMine('POST', '/friends', { email }),
  acceptFriend: (id, shares) => sendMine('PUT', `/friends/${encodeURIComponent(id)}`, { accept: true, shares }),
  shareWithFriend: (id, shares) => sendMine('PUT', `/friends/${encodeURIComponent(id)}`, { shares }),
  removeFriend: (id) => sendMine('DELETE', `/friends/${encodeURIComponent(id)}`),
  fetchFriendFood: (person) => getMine(`/track?person=${encodeURIComponent(person)}`, "Failed to load your friend's food."),
  putFriendFood: (person, id, data, updatedAt) => sendMine('PUT', `/track/food/${id}?person=${encodeURIComponent(person)}`, { data, updatedAt }),
  deleteFriendFood: (person, id, updatedAt) => sendMine('DELETE', `/track/food/${id}?person=${encodeURIComponent(person)}`, { updatedAt }),

  // 10. SYNC JEFIT WORKOUTS (owner only)
  syncJefit: async () => {
    if (!API_URL) throw new Error('API URL is not configured.');
    const res = await fetch(`${API_URL}/fitness/jefit-sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': await bearer()
      }
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || errData.message || 'Failed to sync Jefit workouts.');
    }
    return await res.json();
  }
};
