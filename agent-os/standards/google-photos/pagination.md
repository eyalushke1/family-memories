# Pagination Pattern

The Google Photos Picker API uses `pageToken`/`nextPageToken` for pagination.
(The Library API album calls were removed: Google dropped their read scopes on 2025-03-31.)

**Single page:**
```typescript
const page = await client.listMediaItems(sessionId, pageToken);
return {
  mediaItems: page.mediaItems,
  nextPageToken: page.nextPageToken,
};
```

**Fetch all pages:**
```typescript
const allItems: PickerMediaItemRaw[] = [];
let pageToken: string | undefined;

do {
  const page = await client.listMediaItems(sessionId, pageToken);
  allItems.push(...page.mediaItems);
  pageToken = page.nextPageToken;
} while (pageToken);
```

**Rules:**
- Page size: 100 media items
- Always handle empty arrays in response (`response.mediaItems || []`)
