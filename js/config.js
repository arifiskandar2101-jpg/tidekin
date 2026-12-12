// Optional integrations. Everything here is OFF by default.
export const CONFIG = {
  // Fish photo identification service.
  // TIDEKIN does not include an identification model. To enable suggestions, point this
  // at a service you control that accepts a POST with multipart field "image" and returns:
  //   { "results": [ { "species": "Barramundi", "scientificName": "Lates calcarifer", "confidence": 0.82 } ] }
  // See README.md ("Fish photo identification") for details. Leave empty to disable.
  identifyEndpoint: '',
  identifyServiceName: '',

  // Weather fill-in uses Open-Meteo (free, no account or API key). Set to false to hide the button.
  weatherLookup: true,
};
