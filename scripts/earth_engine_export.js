// Run in Google Earth Engine Code Editor with an eligible free research account.
// Export public satellite samples only. No credentials in this repository.
var aoi = ee.Geometry.Rectangle([73.7,18.4,74.0,18.7]);
var start = '2021-01-01', end = '2021-03-01';
var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(aoi).filterDate(start,end)
  .map(function(im) {
    var scl=im.select('SCL');
    var valid=scl.eq(4).or(scl.eq(5)).or(scl.eq(6)).or(scl.eq(7));
    return im.select(['B4','B8','B11'],['red','nir','swir']).multiply(.0001).updateMask(valid);
  }).median();
var wc=ee.ImageCollection('ESA/WorldCover/v200').first().select('Map');
var classes=wc.remap([10,20,30,40,50,60,70,80,90,95,100],[1,1,1,1,2,4,4,3,4,1,4]).rename('class_id');
var image=s2.addBands(classes).addBands(ee.Image.constant(1).rename('valid')).addBands(ee.Image.pixelLonLat().rename(['lon','lat']));
var samples=image.sample({region:aoi,scale:30,numPixels:1500,seed:42,geometries:false,dropNulls:true}).map(function(f){
  return f.set('label',ee.List(['vegetation','built','water','other']).get(ee.Number(f.get('class_id')).subtract(1)));
});
Export.table.toDrive({collection:samples,description:'terramind_pune_s2_2021',fileFormat:'CSV',selectors:['lat','lon','valid','red','nir','swir','label']});
// Set source to Sentinel-2 SR Harmonized + ESA WorldCover 2021; date represents composite start.
// For LST export, use LANDSAT/LC08/C02/T1_L2 ST_B10 raw DN, QA_PIXEL and QA_RADSAT
// masks, and the same coordinate/valid columns. For SAR export, use comparable
// Sentinel-1 GRD VV dB acquisitions with same orbit/pass and QA, before/after an event.
// Separate thermal samples: date window and median composite explicitly recorded.
var thermal=ee.ImageCollection('LANDSAT/LC08/C02/T1_L2').filterBounds(aoi)
  .filterDate(start,end).filter(ee.Filter.eq('PROCESSING_LEVEL','L2SP'))
  .map(function(im){var qa=im.select('QA_PIXEL');return im.select('ST_B10').rename('lst_dn')
    .updateMask(qa.bitwiseAnd(63).eq(0)).updateMask(im.select('QA_RADSAT').eq(0));}).median();
var thermalSamples=thermal.addBands(ee.Image.constant(1).rename('valid'))
 .addBands(ee.Image.pixelLonLat()).sample({region:aoi,scale:30,numPixels:1500,seed:42,dropNulls:true});
Export.table.toDrive({collection:thermalSamples,description:'terramind_pune_lst_2021',fileFormat:'CSV',selectors:['lat','lon','valid','lst_dn']});
