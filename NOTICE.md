# 資料來源與授權 / Data sources and licences

## 全球航點與航路 — js/data/worldnav.js（GPL v2 或更新版本，全文見 GPL-2.0.txt）
取自 FlightGear fgdata（https://gitlab.com/flightgear/fgdata），由 tools/navconvert.js 轉換格式。原始聲明：
> 600 Version - data cycle 2013.10, build 20131334, metadata FixXP700.  Copyright © 2013, Robin A. Peel (robin@x-plane.com).   This data is free software; you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation; either version 2 of the License, or (at your option) any later version.  This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU General Public License for more details.  You should have received a copy of the GNU General Public License along with this program ("AptNavGNULicence.txt"); if not, write to the Free Software Foundation, Inc., 59 Temple Place, Suite 330, Boston, MA 02111-1307, USA.

## 機場鋪面 — js/data/airports*.js
© OpenStreetMap contributors，Open Database License（https://www.openstreetmap.org/copyright）。轉換後的機場資料同樣依 ODbL 提供。

## 海岸線、機場與頻率
Natural Earth（公眾領域）；OurAirports（公眾領域）。

## 台灣航點、航路與程序
整理自交通部民用航空局臺北飛航情報區電子式飛航指南 eAIP（AIRAC 05/26，https://ais.caa.gov.tw/eaip/）的座標與程序順序等事實資料；航圖為遊戲自行繪製，未收錄官方圖檔。民航局未背書本作品。

## 美國程序 — FAA CIFP
Federal Aviation Administration, Coded Instrument Flight Procedures（不受美國著作權保護）。
The data is provided "as is" without warranty of any kind, express or implied, including merchantability or fitness for a particular purpose. Under 10 U.S.C. 456, no civil action may be brought against the United States on the basis of the content of a navigational aid prepared or disseminated by the FAA.

## 其他機場
沒有可公開轉載的官方資料者，進離場程序由遊戲產生，畫面與航圖標示「模擬」。

## 衛星影像 — img/<ICAO>/t*.jpg
Contains modified Copernicus Sentinel data (2025–2026)，Sentinel-2 L2A，取自 AWS Open Data（https://registry.opendata.aws/sentinel-2-l2a-cogs/）；去雲、合成與裁切由 tools/imagery.py 完成。Copernicus Sentinel 資料依歐盟 Regulation (EU) No 1159/2013 免費開放使用。

## 土地覆蓋 — img/<ICAO>/lc.png
© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium，CC BY 4.0（https://esa-worldcover.org/）。

## 建築、道路與高樓 — img/<ICAO>/bld.bin、roads.json、tall.json
© OpenStreetMap contributors，Open Database License（https://www.openstreetmap.org/copyright）；建築輪廓已簡化成外接矩形與高度。

## 地圖底圖 — js/data/mapdata.js、js/data/relief-world.js
Natural Earth 10m（公眾領域，https://www.naturalearthdata.com/）；世界地形陰影來自下列 Terrain Tiles。

## 地形 — js/data/terrain.js、js/data/terrain/*.js、js/data/relief-world.js
AWS Terrain Tiles（Mapzen / Tilezen），含：
- ArcticDEM terrain data: DEM(s) created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691, and 1542736
- Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017
- Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich
- Canada terrain data contains information licensed under the Open Government Licence – Canada
- Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers
- Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration
- Mexico terrain data source: INEGI, Continental relief, 2016
- New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved)
- Norway terrain data © Kartverket
- United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved
- United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey

## 即時天氣
Weather data by Open-Meteo.com（CC BY 4.0，免費介面僅限非商業使用）。

## 程式庫與字型
three.js r128（MIT）；Roboto 字型（Apache 2.0 / OFL，由 Google Fonts 提供）。
