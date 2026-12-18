export interface ArticleState {
  readonly name: 'draft' | 'review' | 'online';
  edit(article: Article, text: string): string;
  next(article: Article): string;
}

const draft: ArticleState = {
  name: 'draft',
  edit(article, text) { article.text = text; return 'Saved'; },
  next(article) {
    if (!article.text) return 'An empty article cannot be sent';
    article.state = review;
    return 'Sent to the editor';
  },
};

const review: ArticleState = {
  name: 'review',
  edit() { return 'Not now: the editor is reading it'; },
  next(article) { article.state = online; return 'Published'; },
};

const online: ArticleState = {
  name: 'online',
  edit(article, text) {
    article.text = text;
    article.state = draft;
    return 'Saved, must be checked again';
  },
  next() { return 'It is already online'; },
};

// No "if (status === …)" here. The state answers.
export class Article {
  text = '';
  state: ArticleState = draft;
  edit(text: string) { return this.state.edit(this, text); }
  next() { return this.state.next(this); }
}
