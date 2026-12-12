const reviewsQuery = `
  query getReviews($filters: BookReviewsFilterInput!, $pagination: PaginationInput) {
    getReviews(filters: $filters, pagination: $pagination) {
      totalCount
      pageInfo { nextPageToken }
      edges {
        node {
          id
          text
          rating
          preciseRating
          createdAt
          spoilerStatus
          creator { name }
          shelving { webUrl }
        }
      }
    }
  }
`;

export function findReviewWorkId(state, bookId) {
  const values = Object.values(state || {});
  const book = values.find(item => item?.__typename === "Book" && String(item.legacyId) === bookId);
  const reviewWork = book?.work?.__ref && state[book.work.__ref];
  const works = values.filter(item => item?.__typename === "Work");
  const workId = reviewWork?.id || (works.length === 1 ? works[0].id : "");
  return /^kca:\/\/work\//.test(workId || "") ? workId : "";
}

export async function fetchReviewPage({ workId, languageCode, after, signal, fetcher = fetch }) {
  const response = await fetcher("https://www.goodreads.com/api/graphql", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      operationName: "getReviews",
      query: reviewsQuery,
      variables: {
        filters: { resourceType: "WORK", resourceId: workId, languageCode },
        pagination: { limit: 30, ...(after ? { after } : {}) }
      }
    }),
    signal
  });
  if (!response.ok) throw new Error(`Goodreads could not load reviews (HTTP ${response.status}).`);
  const result = await response.json();
  const data = result.data?.getReviews;
  if (result.errors?.length || !data || !Array.isArray(data.edges)) {
    throw new Error("Goodreads did not return the filtered review list.");
  }
  return {
    entries: data.edges.map(edge => edge?.node).filter(review => review?.id && review.text?.trim()),
    total: data.totalCount,
    next: data.pageInfo?.nextPageToken || ""
  };
}
