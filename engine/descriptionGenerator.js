function generateSummary(api) {
  return `${api.method} ${api.path}`;
}

function generateDescription(api) {
  const map = {
    "GET /articles": "Retrieve a paginated list of articles.",
    "GET /articles/feed": "Get personalized article feed.",
    "POST /articles": "Create a new article.",
    "GET /articles/:slug": "Retrieve a single article.",
    "PUT /articles/:slug": "Update an existing article.",
    "DELETE /articles/:slug": "Delete an article.",
    "POST /articles/:slug/comments": "Add a comment to an article.",
    "POST /articles/:slug/favorite": "Favorite an article.",
    "DELETE /articles/:slug/favorite": "Unfavorite an article.",
    "POST /users": "Register a new user.",
    "POST /users/login": "Authenticate user.",
    "GET /user": "Get current authenticated user.",
    "PUT /user": "Update current user profile."
  };

  return map[`${api.method} ${api.path}`] || generateSummary(api);
}

module.exports = { generateSummary, generateDescription };
