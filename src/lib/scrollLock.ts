let bodyScrollLockCount = 0;
let bodyScrollTop = 0;
let previousBodyOverflow = '';
let previousBodyPosition = '';
let previousBodyTop = '';
let previousBodyWidth = '';
let previousBodyLeft = '';
let previousBodyRight = '';
let previousBodyTouchAction = '';
let previousHtmlOverflow = '';

export function lockBodyScroll() {
  if (typeof document === 'undefined') return;

  if (bodyScrollLockCount === 0) {
    bodyScrollTop = window.scrollY || window.pageYOffset || 0;

    previousBodyOverflow = document.body.style.overflow;
    previousBodyPosition = document.body.style.position;
    previousBodyTop = document.body.style.top;
    previousBodyWidth = document.body.style.width;
    previousBodyLeft = document.body.style.left;
    previousBodyRight = document.body.style.right;
    previousBodyTouchAction = document.body.style.touchAction;
    previousHtmlOverflow = document.documentElement.style.overflow;

    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.top = `-${bodyScrollTop}px`;
    document.body.style.width = '100%';
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.touchAction = 'manipulation';
  }

  bodyScrollLockCount += 1;
}

export function unlockBodyScroll() {
  if (typeof document === 'undefined') return;
  if (bodyScrollLockCount === 0) return;

  bodyScrollLockCount -= 1;

  if (bodyScrollLockCount === 0) {
    document.documentElement.style.overflow = previousHtmlOverflow;
    document.body.style.overflow = previousBodyOverflow;
    document.body.style.position = previousBodyPosition;
    document.body.style.top = previousBodyTop;
    document.body.style.width = previousBodyWidth;
    document.body.style.left = previousBodyLeft;
    document.body.style.right = previousBodyRight;
    document.body.style.touchAction = previousBodyTouchAction;
    window.scrollTo(0, bodyScrollTop);
  }
}
