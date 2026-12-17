import asyncio
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

ROOT = Path(__file__).resolve().parents[1]
MBID = 'f683c6bd-00bc-4d4a-b3bb-e287686ca6f5'
ALT = '1f392181-2042-4aad-9e2b-0e0c00c18a20'

class StudioContract(unittest.TestCase):
    def test_local_only_toolset_and_evidence(self):
        async def run():
            with tempfile.TemporaryDirectory() as directory:
                file = Path(directory) / 'catalog.json'
                initial = json.dumps({'recordings': [
                    {'id':'take-a','title':'Test Song','artist':'Demo','version':'Album','duration_ms':311000,'mbid':MBID,'path':'do not disclose'},
                    {'id':'take-b','title':'Test Song','artist':'Demo','version':'Alternate','duration_ms':288000,'mbid':ALT},
                ]})
                file.write_text(initial, encoding='utf-8')
                config = StdioServerParameters(command=sys.executable,args=[str(ROOT/'server.py')],env={'MUSAIX_CATALOG_PATH':str(file)})
                async with stdio_client(config) as (reader, writer):
                    async with ClientSession(reader, writer) as session:
                        await session.initialize()
                        listing = await session.list_tools()
                        self.assertEqual({t.name for t in listing.tools}, {'search_tracks','get_recording_evidence'})
                        self.assertTrue(all(t.annotations.readOnlyHint for t in listing.tools))
                        result = await session.call_tool('search_tracks', {'query':'TEST SONG'})
                        self.assertFalse(result.isError)
                        hits = result.structuredContent
                        self.assertEqual([row['recording_id'] for row in hits['recordings']], ['take-a','take-b'])
                        self.assertNotIn('do not disclose', str(hits))
                        ev = await session.call_tool('get_recording_evidence', {'recording_id':'take-a'})
                        self.assertFalse(ev.isError)
                        self.assertEqual(ev.structuredContent['recording']['musicbrainz_id'], MBID)
                        self.assertEqual(ev.structuredContent['audio']['status'], 'not_checked')
                        x = await session.call_tool('get_recording_evidence', {'recording_id':'../catalog.json'})
                        self.assertEqual(x.structuredContent['status'], 'not_found')
                self.assertEqual(file.read_text(encoding='utf-8'), initial)
        asyncio.run(run())
