// The approved offer as cv-server returned it, from the button or from the cron.
// Both generators and the e-mail read it from here.
const { id, oferta } = $input.first().json;
return [{ json: { id, oferta: oferta || {} } }];
