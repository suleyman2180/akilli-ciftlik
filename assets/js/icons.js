/**
 * İkon Yardımcısı - Lucide SVG entegrasyonu
 */
window.CinarIcons = {
  refresh(root = document) {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons({ root });
    }
  },
  tag(name, cls = '') {
    return `<i data-lucide="${name}" class="${cls}"></i>`;
  }
};
