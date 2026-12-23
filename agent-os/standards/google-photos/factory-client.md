# Factory Client Pattern

Use factory functions that return API clients bound to a profile.

```typescript
// Good: Factory returns profile-scoped client
const client = createPickerClient(profileId);
const session = await client.createSession();
const items = await client.getAllMediaItems(session.id);

// Bad: Passing profileId to every call
await createSession(profileId);
await getAllMediaItems(profileId, sessionId);
```

**Why:**
- Encapsulates auth token management per-profile
- Methods don't need profileId repeatedly
- Internal `apiRequest()` handles Bearer token injection

**Implementation:**
- Factory creates closure over `profileId`
- Internal helper fetches/refreshes token before each request
- Returns object with all API methods
