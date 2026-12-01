import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/** Scrolls to the top on route change, or to `#id` when the URL has a hash. */
function ScrollToTop() {
    const { pathname, hash } = useLocation();

    useEffect(() => {
        if (!hash) {
            window.scrollTo(0, 0);
            return;
        }
        // The target may render a frame or two after navigation, so retry briefly
        let tries = 0;
        let frame = 0;
        const find = () => {
            const el = document.getElementById(decodeURIComponent(hash.slice(1)));
            if (el) el.scrollIntoView({ block: "start" });
            else if (tries++ < 20) frame = requestAnimationFrame(find);
        };
        find();
        return () => cancelAnimationFrame(frame);
    }, [pathname, hash]);

    return null;
}

export default ScrollToTop;
