(() => {
  const carouselSelector = 'main section.Carousel[data-testid="carousel"]';
  const gridClass = "unfolded-recommendations-grid";
  let queued = false;

  function arrangeRecommendations() {
    queued = false;
    for (const carousel of document.querySelectorAll(carouselSelector)) {
      const header = carousel.querySelector(':scope > [data-testid="header"]');
      const title = header?.textContent.replace(/\s+/g, " ").trim();
      const items = carousel.querySelector('ul.CarouselGroup[data-testid="items"]');
      if (!items?.children.length || !/^Readers also enjoyed$/i.test(title)) continue;

      carousel.classList.add(gridClass);
      for (const link of items.querySelectorAll('a.BookCard__stretchedLink[tabindex="-1"]')) {
        link.tabIndex = 0;
      }
    }
  }

  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(arrangeRecommendations);
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["tabindex"]
  });
  arrangeRecommendations();
})();
