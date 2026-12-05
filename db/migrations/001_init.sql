CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE areas (id text PRIMARY KEY, name text NOT NULL, geom geometry(Polygon,4326) NOT NULL, CHECK(ST_IsValid(geom)));
CREATE INDEX areas_geom_idx ON areas USING gist(geom);
INSERT INTO areas VALUES ('pune','Pune pilot bounding box',ST_MakeEnvelope(73.7,18.4,74.0,18.7,4326));
