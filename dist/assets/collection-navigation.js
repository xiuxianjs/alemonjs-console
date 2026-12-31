function r(r,e,t){switch(r){case"Home":return 0;case"End":return t-1;case"ArrowLeft":case"ArrowUp":return(e+t-1)%t;case"ArrowRight":case"ArrowDown":return(e+1)%t;default:return}}export{r as n};
